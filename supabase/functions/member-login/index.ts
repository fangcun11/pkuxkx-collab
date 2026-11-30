import { createClient } from 'npm:@supabase/supabase-js@2'

const MAX_FAILURES = 5
const LOCK_MINUTES = 30
const PERMANENT_LOCK_THRESHOLD = 3
const LOCK_WINDOW_HOURS = 24
const IP_WINDOW_MINUTES = 15
const IP_MAX_FAILURES = 30
const INTERNAL_DOMAIN = 'members.pkuxkx.local'

type Credential = {
  user_id: string
  username: string
  email: string
  password_hash: string
  failed_count: number
  first_failed_at: string | null
  locked_at: string | null
  locked_until: string | null
  permanent_lock: boolean
  lock_count: number
  lock_window_started_at: string | null
  must_change_password: boolean
  last_login_at: string | null
}

function corsHeaders(req: Request): Record<string, string> {
  const configured = (Deno.env.get('APP_ORIGIN') ?? '*').split(',').map((item) => item.trim()).filter(Boolean)
  const origin = req.headers.get('origin') ?? ''
  const allowOrigin = configured.includes('*') || configured.length === 0
    ? '*'
    : (configured.includes(origin) ? origin : configured[0])

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

function json(data: unknown, status: number, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, 'content-type': 'application/json; charset=utf-8' },
  })
}

function fail(message: string, status: number, cors: Record<string, string>, code = 'bad_request', extra: Record<string, unknown> = {}): Response {
  return json({ ok: false, error: { code, message }, ...extra }, status, cors)
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    key,
    256,
  )
  return new Uint8Array(bits)
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iterationText, saltHex, hashHex] = stored.split('$')
  if (scheme !== 'pbkdf2' || !iterationText || !saltHex || !hashHex) return false
  const actual = await derive(password, hexToBytes(saltHex), Number(iterationText))
  const expected = hexToBytes(hashHex)
  if (actual.length !== expected.length) return false
  let diff = 0
  for (let i = 0; i < actual.length; i += 1) diff |= actual[i] ^ expected[i]
  return diff === 0
}

async function dummyVerify(password: string): Promise<void> {
  await derive(password, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]), 210000)
}

function normalizeUsername(value: unknown): string {
  return String(value ?? '').trim().toLowerCase()
}

function within(value: string | null, millis: number): boolean {
  if (!value) return false
  return Date.now() - new Date(value).getTime() < millis
}

async function logEvent(
  supabase: ReturnType<typeof createClient>,
  input: { userId?: string | null; username: string; ip: string; success: boolean; reason?: string },
): Promise<void> {
  try {
    await supabase.from('login_events').insert({
      user_id: input.userId ?? null,
      username: input.username,
      ip: input.ip,
      success: input.success,
      reason: input.reason ?? null,
    })
  } catch {
    // Login must not fail because the audit insert failed.
  }
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return fail('Only POST is supported.', 405, cors, 'method_not_allowed')

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) {
    return fail('Supabase runtime is not configured.', 500, cors, 'server_config')
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'

  try {
    const body = await req.json().catch(() => ({})) as { username?: string; password?: string }
    const username = normalizeUsername(body.username)
    const password = String(body.password ?? '')

    if (!username || !password) {
      return fail('请输入账号和密码。', 400, cors, 'missing_fields')
    }

    const since = new Date(Date.now() - IP_WINDOW_MINUTES * 60_000).toISOString()
    const { count: ipFailures } = await supabase
      .from('login_events')
      .select('id', { count: 'exact', head: true })
      .eq('ip', ip)
      .eq('success', false)
      .gte('created_at', since)

    if ((ipFailures ?? 0) >= IP_MAX_FAILURES) {
      return fail('尝试次数过多，请稍后再试。', 429, cors, 'rate_limited')
    }

    const { data: credential, error: credentialError } = await supabase
      .from('member_credentials')
      .select('*')
      .eq('username', username)
      .maybeSingle<Credential>()

    if (credentialError) throw credentialError

    if (!credential) {
      await dummyVerify(password)
      await logEvent(supabase, { username, ip, success: false, reason: 'unknown_user' })
      return fail('账号或密码不正确。', 401, cors, 'invalid_credentials')
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, display_name, role, status')
      .eq('id', credential.user_id)
      .maybeSingle()

    if (profileError) throw profileError
    if (!profile) {
      await dummyVerify(password)
      await logEvent(supabase, { userId: credential.user_id, username, ip, success: false, reason: 'missing_profile' })
      return fail('账号或密码不正确。', 401, cors, 'invalid_credentials')
    }

    if (profile.status !== 'active') {
      await logEvent(supabase, { userId: credential.user_id, username, ip, success: false, reason: 'disabled' })
      return fail('账号已停用，请联系主控。', 403, cors, 'account_disabled')
    }

    if (credential.permanent_lock) {
      await logEvent(supabase, { userId: credential.user_id, username, ip, success: false, reason: 'permanent_lock' })
      return fail('账号已锁定，请联系主控解锁。', 423, cors, 'account_locked')
    }

    if (credential.locked_until && new Date(credential.locked_until).getTime() > Date.now()) {
      await logEvent(supabase, { userId: credential.user_id, username, ip, success: false, reason: 'temporary_lock' })
      return fail('账号已锁定，请稍后再试或联系主控。', 423, cors, 'account_locked', {
        locked_until: credential.locked_until,
      })
    }

    const valid = await verifyPassword(password, credential.password_hash)

    if (!valid) {
      const failureWindow = within(credential.first_failed_at, 15 * 60_000)
      const failedCount = failureWindow ? credential.failed_count + 1 : 1
      const shouldLock = failedCount >= MAX_FAILURES

      if (!shouldLock) {
        await supabase
          .from('member_credentials')
          .update({
            failed_count: failedCount,
            first_failed_at: failureWindow ? credential.first_failed_at : new Date().toISOString(),
          })
          .eq('user_id', credential.user_id)
        await logEvent(supabase, { userId: credential.user_id, username, ip, success: false, reason: 'bad_password' })
        return fail('账号或密码不正确。', 401, cors, 'invalid_credentials')
      }

      const lockWindow = within(credential.lock_window_started_at, LOCK_WINDOW_HOURS * 60 * 60_000)
      const lockCount = lockWindow ? credential.lock_count + 1 : 1
      const permanent = lockCount >= PERMANENT_LOCK_THRESHOLD
      const lockedUntil = permanent ? null : new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString()

      await supabase
        .from('member_credentials')
        .update({
          failed_count: 0,
          first_failed_at: null,
          locked_at: new Date().toISOString(),
          locked_until: lockedUntil,
          permanent_lock: permanent,
          lock_count: lockCount,
          lock_window_started_at: lockWindow ? credential.lock_window_started_at : new Date().toISOString(),
        })
        .eq('user_id', credential.user_id)

      try {
        await supabase.auth.admin.updateUserById(credential.user_id, {
          ban_duration: permanent ? '876000h' : `${LOCK_MINUTES}m`,
        })
      } catch {
        // The lock row still blocks login even if the ban call fails.
      }

      await logEvent(supabase, {
        userId: credential.user_id,
        username,
        ip,
        success: false,
        reason: permanent ? 'permanent_lock' : 'temporary_lock',
      })

      return fail(
        permanent ? '密码错误次数过多，账号已锁定，请联系主控解锁。' : `密码错误次数过多，账号已锁定 ${LOCK_MINUTES} 分钟。`,
        423,
        cors,
        'account_locked',
        { locked_until: lockedUntil, permanent },
      )
    }

    await supabase
      .from('member_credentials')
      .update({
        failed_count: 0,
        first_failed_at: null,
        locked_at: null,
        locked_until: null,
        permanent_lock: false,
        last_login_at: new Date().toISOString(),
      })
      .eq('user_id', credential.user_id)

    const email = credential.email || `${credential.username}@${INTERNAL_DOMAIN}`
    const { data: link, error: linkError } = await supabase.auth.admin.generateLink({
      type: 'magiclink',
      email,
    })

    if (linkError) throw linkError
    const tokenHash = link.properties?.hashed_token
    if (!tokenHash) throw new Error('No token hash returned')

    await logEvent(supabase, { userId: credential.user_id, username, ip, success: true })

    return json({
      ok: true,
      token_hash: tokenHash,
      must_change_password: credential.must_change_password,
    }, 200, cors)
  } catch (cause) {
    console.error('member-login failed', cause)
    return fail('登录失败，请稍后再试。', 500, cors, 'server_error')
  }
})
