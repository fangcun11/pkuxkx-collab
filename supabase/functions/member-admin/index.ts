import { createClient } from 'npm:@supabase/supabase-js@2'

const INTERNAL_DOMAIN = 'members.pkuxkx.local'
const ITERATIONS = 210000
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_-]{2,31}$/

type Body = {
  action?: string
  username?: string
  displayName?: string
  role?: string
  userId?: string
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

function fail(message: string, status: number, cors: Record<string, string>, code = 'bad_request'): Response {
  return json({ ok: false, error: { code, message } }, status, cors)
}

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function randomString(length: number, alphabet: string): string {
  const values = crypto.getRandomValues(new Uint8Array(length))
  return [...values].map((value) => alphabet[value % alphabet.length]).join('')
}

function randomPassword(): string {
  const lower = 'abcdefghjkmnpqrstuvwxyz'
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const digits = '23456789'
  const symbols = '!@#$%^&*'
  const all = lower + upper + digits + symbols
  const required = [
    lower[Math.floor(Math.random() * lower.length)],
    upper[Math.floor(Math.random() * upper.length)],
    digits[Math.floor(Math.random() * digits.length)],
    symbols[Math.floor(Math.random() * symbols.length)],
  ]
  const rest = randomString(16, all).split('')
  const chars = [...required, ...rest]
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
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

function normalizeUsername(value: unknown): string {
  return String(value ?? '').trim().toLowerCase()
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

    const { data: caller } = await service
      .from('profiles')
      .select('id, role, status')
      .eq('id', userData.user.id)
      .maybeSingle()

    if (!caller || caller.role !== 'owner' || caller.status !== 'active') {
      return fail('只有主控可以管理成员。', 403, cors, 'forbidden')
    }

    const body = await req.json().catch(() => ({})) as Body
    const action = String(body.action ?? '')

    if (action === 'list') {
      const [{ data: profiles, error: profilesError }, { data: credentials, error: credentialsError }] = await Promise.all([
        service.from('profiles').select('id, username, display_name, role, status, created_at').order('created_at'),
        service.from('member_credentials').select('user_id, username, failed_count, locked_at, locked_until, permanent_lock, lock_count, last_login_at, must_change_password'),
      ])
      if (profilesError) throw profilesError
      if (credentialsError) throw credentialsError

      const byUser = new Map((credentials ?? []).map((item) => [item.user_id, item]))
      return json({
        ok: true,
        members: (profiles ?? []).map((profile) => ({
          ...profile,
          credentials: byUser.get(profile.id) ?? null,
        })),
      }, 200, cors)
    }

    if (action === 'create') {
      const username = normalizeUsername(body.username)
      const displayName = String(body.displayName ?? '').trim() || username
      const role = body.role === 'owner' ? 'owner' : 'member'

      if (!USERNAME_PATTERN.test(username)) {
        return fail('账号需为 3–32 位小写字母、数字、下划线或短横线。', 400, cors, 'invalid_username')
      }

      const [{ data: usernameClash }, { data: displayClash }] = await Promise.all([
        service.from('profiles').select('id').eq('username', username).maybeSingle(),
        service.from('profiles').select('id').eq('display_name', displayName).maybeSingle(),
      ])
      if (usernameClash || displayClash) return fail('账号或显示名已存在。', 409, cors, 'duplicate')

      const password = randomPassword()
      const email = `${username}@${INTERNAL_DOMAIN}`
      const authPassword = bytesToHex(crypto.getRandomValues(new Uint8Array(24)))

      const { data: created, error: createError } = await service.auth.admin.createUser({
        email,
        password: authPassword,
        email_confirm: true,
        user_metadata: { user_name: username, full_name: displayName },
      })
      if (createError || !created.user) {
        return fail(createError?.message ?? '创建账号失败。', 409, cors, 'create_failed')
      }

      const userId = created.user.id
      try {
        const { error: profileError } = await service
          .from('profiles')
          .update({ username, display_name: displayName, role, status: 'active' })
          .eq('id', userId)
        if (profileError) throw profileError

        const { error: credentialError } = await service
          .from('member_credentials')
          .insert({
            user_id: userId,
            username,
            email,
            password_hash: await hashPassword(password),
            must_change_password: false,
          })
        if (credentialError) throw credentialError
      } catch (cause) {
        await service.auth.admin.deleteUser(userId).catch(() => {})
        throw cause
      }

      return json({
        ok: true,
        member: { id: userId, username, display_name: displayName, role, status: 'active' },
        password,
      }, 200, cors)
    }

    const userId = String(body.userId ?? '').trim()
    if (!userId) return fail('缺少成员 ID。', 400, cors, 'missing_user')

    if (action === 'reset') {
      const password = randomPassword()
      const { data: profile } = await service
        .from('profiles')
        .select('id, username, display_name, status')
        .eq('id', userId)
        .maybeSingle()
      if (!profile) return fail('成员不存在。', 404, cors, 'not_found')

      const username = profile.username || `user_${userId.slice(0, 8)}`
      const email = `${username}@${INTERNAL_DOMAIN}`

      const { error } = await service
        .from('member_credentials')
        .upsert({
          user_id: userId,
          username,
          email,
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
      if (error) throw error

      await service.auth.admin.updateUserById(userId, {
        email,
        email_confirm: true,
        ban_duration: 'none',
      }).catch(() => {})
      return json({ ok: true, password }, 200, cors)
    }

    if (action === 'unlock') {
      const { data: credential } = await service
        .from('member_credentials')
        .select('permanent_lock, lock_count, lock_window_started_at')
        .eq('user_id', userId)
        .maybeSingle()

      // A permanent lock is a full reset. A temporary unlock keeps the 24h
      // lock counter so three lockouts still escalate to a permanent lock.
      const resetCounter = Boolean(credential?.permanent_lock)
      const { error } = await service
        .from('member_credentials')
        .update({
          failed_count: 0,
          first_failed_at: null,
          locked_at: null,
          locked_until: null,
          permanent_lock: false,
          ...(resetCounter ? { lock_count: 0, lock_window_started_at: null } : {}),
        })
        .eq('user_id', userId)
      if (error) throw error

      await service.auth.admin.updateUserById(userId, { ban_duration: 'none' }).catch(() => {})
      return json({ ok: true }, 200, cors)
    }

    if (action === 'disable' || action === 'enable') {
      const status = action === 'disable' ? 'disabled' : 'active'
      const { error } = await service.from('profiles').update({ status }).eq('id', userId)
      if (error) throw error

      await service.auth.admin.updateUserById(userId, {
        ban_duration: status === 'disabled' ? '876000h' : 'none',
      }).catch(() => {})

      if (status === 'active') {
        await service.from('member_credentials').update({
          failed_count: 0,
          first_failed_at: null,
          locked_at: null,
          locked_until: null,
          permanent_lock: false,
        }).eq('user_id', userId)
      }

      return json({ ok: true, status }, 200, cors)
    }

    return fail('Unknown action.', 400, cors, 'unknown_action')
  } catch (cause) {
    console.error('member-admin failed', cause)
    return fail('成员操作失败，请稍后再试。', 500, cors, 'server_error')
  }
})
