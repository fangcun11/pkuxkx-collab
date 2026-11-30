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
  if (!supabaseUrl || !serviceRoleKey) {
    return fail('Supabase runtime is not configured.', 500, cors, 'server_config')
  }

  const service = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  try {
    const { count: owners } = await service
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'owner')

    if ((owners ?? 0) > 0) {
      return fail('主控已存在，初始化入口已关闭。', 409, cors, 'already_initialized')
    }

    const body = await req.json().catch(() => ({})) as {
      username?: string
      password?: string
      displayName?: string
    }
    const username = String(body.username ?? '').trim().toLowerCase()
    const password = String(body.password ?? '')
    const displayName = String(body.displayName ?? '').trim() || username

    if (!USERNAME_PATTERN.test(username)) {
      return fail('账号需为 3–32 位小写字母、数字、下划线或短横线。', 400, cors, 'invalid_username')
    }
    if (password.length < 12) {
      return fail('密码至少 12 位。', 400, cors, 'weak_password')
    }

    const email = `${username}@${INTERNAL_DOMAIN}`
    const authPassword = bytesToHex(crypto.getRandomValues(new Uint8Array(24)))

    const { data: created, error: createError } = await service.auth.admin.createUser({
      email,
      password: authPassword,
      email_confirm: true,
      user_metadata: { user_name: username, full_name: displayName },
    })
    if (createError || !created.user) {
      return fail(createError?.message ?? '创建主控失败。', 409, cors, 'create_failed')
    }

    const userId = created.user.id
    try {
      const { error: profileError } = await service
        .from('profiles')
        .update({ username, display_name: displayName, role: 'owner', status: 'active' })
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

    return json({ ok: true, username }, 200, cors)
  } catch (cause) {
    console.error('member-bootstrap failed', cause)
    return fail('初始化失败，请稍后再试。', 500, cors, 'server_error')
  }
})
