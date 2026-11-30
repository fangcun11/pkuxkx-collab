import { createClient } from 'npm:@supabase/supabase-js@2'

const INTERNAL_DOMAIN = 'members.pkuxkx.local'
const ITERATIONS = 210000
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_-]{2,31}$/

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

function fail(message: string, status: number, cors: Record<string, string>, code = 'bad_request'): Response {
  return json({ ok: false, error: { code, message } }, status, cors)
}

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    key,
    256,
  )
  return `pbkdf2$${ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return fail('Only POST is supported.', 405, cors, 'method_not_allowed')

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return fail('Supabase runtime is not configured.', 500, cors, 'server_config')
  }

  const authHeader = req.headers.get('authorization') ?? ''
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return fail('Missing session.', 401, cors, 'missing_session')
  }

  const authClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const service = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  try {
    const { data: userData, error: userError } = await authClient.auth.getUser()
    if (userError || !userData.user) return fail('登录已失效，请重新登录。', 401, cors, 'invalid_session')

    const body = await req.json().catch(() => ({})) as {
      action?: string
      username?: string
      password?: string
    }

    if (body.action !== 'set_password') return fail('Unknown action.', 400, cors, 'unknown_action')

    const username = String(body.username ?? '').trim().toLowerCase()
    const password = String(body.password ?? '')

    if (!USERNAME_PATTERN.test(username)) {
      return fail('账号需为 3–32 位小写字母、数字、下划线或短横线。', 400, cors, 'invalid_username')
    }
    if (password.length < 12) {
      return fail('密码至少 12 位。', 400, cors, 'weak_password')
    }

    const userId = userData.user.id
    const { data: clash } = await service
      .from('profiles')
      .select('id')
      .eq('username', username)
      .neq('id', userId)
      .maybeSingle()
    if (clash) return fail('这个账号已被占用。', 409, cors, 'duplicate_username')

    const { error: profileError } = await service
      .from('profiles')
      .update({ username })
      .eq('id', userId)
    if (profileError) throw profileError

    const { error: credentialError } = await service
      .from('member_credentials')
      .upsert({
        user_id: userId,
        username,
        email: `${username}@${INTERNAL_DOMAIN}`,
        password_hash: await hashPassword(password),
        failed_count: 0,
        first_failed_at: null,
        locked_at: null,
        locked_until: null,
        permanent_lock: false,
        lock_count: 0,
        lock_window_started_at: null,
        must_change_password: false,
      }, { onConflict: 'user_id' })
    if (credentialError) throw credentialError

    const authEmail = `${username}@${INTERNAL_DOMAIN}`
    await service.auth.admin.updateUserById(userId, {
      email: authEmail,
      email_confirm: true,
      ban_duration: 'none',
    }).catch(() => {})

    return json({ ok: true, username }, 200, cors)
  } catch (cause) {
    console.error('member-self failed', cause)
    return fail('保存密码失败，请稍后再试。', 500, cors, 'server_error')
  }
})
