import { createClient } from 'npm:@supabase/supabase-js@2'

type JsonRecord = Record<string, unknown>

const encoder = new TextEncoder()

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

function fail(message: string, status: number, code: string): Response {
  return json({ ok: false, error: { code, message } }, status)
}

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonRecord
    : {}
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function stringOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  return text ? text : null
}

function numberOrNull(value: unknown): number | null {
  const number = Number(value)
  return Number.isFinite(number) ? Math.trunc(number) : null
}

function hex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

function safeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false
  let diff = 0
  for (let index = 0; index < left.length; index += 1) {
    diff |= left.charCodeAt(index) ^ right.charCodeAt(index)
  }
  return diff === 0
}

async function verifySignature(secret: string, body: string, signature: string): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(body))
  return safeEqual(signature, `sha256=${hex(digest)}`)
}

function normalizeCiStatus(status: string | null, conclusion: string | null): string {
  if (status !== 'completed') return 'pending'
  switch (conclusion) {
    case 'success':
      return 'success'
    case 'failure':
    case 'timed_out':
    case 'action_required':
      return 'failure'
    case 'cancelled':
      return 'cancelled'
    case 'neutral':
    case 'skipped':
      return 'neutral'
    default:
      return 'pending'
  }
}

function pullRequestState(pr: JsonRecord): string {
  if (pr.merged === true) return 'merged'
  if (pr.draft === true) return 'draft'
  return pr.state === 'closed' ? 'closed' : 'open'
}

async function findTask(
  supabase: ReturnType<typeof createClient>,
  prUrl: string | null,
  prNumber: number | null,
  branch: string | null,
): Promise<Record<string, unknown> | null> {
  if (prUrl) {
    const { data, error } = await supabase
      .from('tasks')
      .select('*')
      .eq('pr_url', prUrl)
      .maybeSingle()
    if (error) throw error
    if (data) return data as Record<string, unknown>
  }

  if (prNumber) {
    const { data, error } = await supabase
      .from('tasks')
      .select('*')
      .eq('pr_number', prNumber)
      .maybeSingle()
    if (error) throw error
    if (data) return data as Record<string, unknown>
  }

  if (branch) {
    const { data, error } = await supabase
      .from('tasks')
      .select('*')
      .eq('branch', branch)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) throw error
    if (data) return data as Record<string, unknown>
  }

  return null
}

async function updateTask(
  supabase: ReturnType<typeof createClient>,
  taskId: string,
  patch: JsonRecord,
): Promise<void> {
  const { error } = await supabase.from('tasks').update(patch).eq('id', taskId)
  if (error) throw error
}

async function writeEvent(
  supabase: ReturnType<typeof createClient>,
  taskId: string,
  action: string,
  detail: JsonRecord,
): Promise<void> {
  const { error } = await supabase.from('events').insert({
    task_id: taskId,
    actor: 'github',
    action,
    detail,
  })
  if (error) throw error
}

async function handlePullRequest(
  supabase: ReturnType<typeof createClient>,
  payload: JsonRecord,
): Promise<{ taskId: string | null; action: string | null }> {
  const pr = asRecord(payload.pull_request)
  const repository = asRecord(payload.repository)
  const head = asRecord(pr.head)
  const prUrl = stringOrNull(pr.html_url)
  const prNumber = numberOrNull(pr.number)
  const branch = stringOrNull(head.ref)

  const task = await findTask(supabase, prUrl, prNumber, branch)
  if (!task) return { taskId: null, action: 'unmatched' }

  const taskId = String(task.id)
  const patch: JsonRecord = {
    pr_url: prUrl,
    pr_number: prNumber,
    pr_title: stringOrNull(pr.title),
    pr_state: pullRequestState(pr),
    pr_updated_at: new Date().toISOString(),
  }
  if (!task.branch && branch) patch.branch = branch

  await updateTask(supabase, taskId, patch)
  await writeEvent(supabase, taskId, 'github.pr', {
    action: stringOrNull(payload.action),
    repo: stringOrNull(repository.full_name),
    number: prNumber,
    url: prUrl,
    branch,
    state: patch.pr_state,
    title: patch.pr_title,
  })

  return { taskId, action: stringOrNull(payload.action) }
}

async function handleCi(
  supabase: ReturnType<typeof createClient>,
  payload: JsonRecord,
  eventName: string,
): Promise<{ taskId: string | null; action: string | null }> {
  const raw = payload.check_suite ?? payload.workflow_run ?? payload.check_run
  const check = asRecord(raw)
  const repository = asRecord(payload.repository)
  const pullRequests = asArray(check.pull_requests)
  const firstPr = asRecord(pullRequests[0])
  const head = asRecord(firstPr.head)
  const prNumber = numberOrNull(firstPr.number)
  const prUrl = stringOrNull(firstPr.html_url)
  const branch = stringOrNull(check.head_branch) ?? stringOrNull(head.ref)
  const status = stringOrNull(check.status)
  const conclusion = stringOrNull(check.conclusion)

  const task = await findTask(supabase, prUrl, prNumber, branch)
  if (!task) return { taskId: null, action: 'unmatched' }

  const taskId = String(task.id)
  const htmlUrl = stringOrNull(check.html_url)
  const fallbackUrl = stringOrNull(check.details_url) ?? stringOrNull(check.url)
  // check_suite 只有 API url，常在 workflow_run 之后到达；不要用它覆盖已有的 Actions 页面链接。
  const ciUrl = htmlUrl ??
    (task.ci_url && String(task.ci_url).includes('/actions/runs/') ? String(task.ci_url) : fallbackUrl)
  const patch: JsonRecord = {
    ci_status: normalizeCiStatus(status, conclusion),
    ci_url: ciUrl,
    ci_updated_at: new Date().toISOString(),
  }
  if (prNumber && !task.pr_number) patch.pr_number = prNumber
  if (!task.branch && branch) patch.branch = branch

  await updateTask(supabase, taskId, patch)
  await writeEvent(supabase, taskId, 'github.ci', {
    event: eventName,
    repo: stringOrNull(repository.full_name),
    workflow: stringOrNull(check.name) ?? stringOrNull(asRecord(payload.workflow_run).name),
    status,
    conclusion,
    normalized: patch.ci_status,
    url: ciUrl,
    sha: stringOrNull(check.head_sha),
    branch,
    pr_number: prNumber,
  })

  return { taskId, action: stringOrNull(payload.action) }
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return fail('Only POST is supported.', 405, 'method_not_allowed')
  }

  const secret = Deno.env.get('GITHUB_WEBHOOK_SECRET')
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!secret || !supabaseUrl || !serviceRoleKey) {
    return fail('Webhook is not configured.', 500, 'server_config')
  }

  const body = await req.text()
  const signature = req.headers.get('x-hub-signature-256') ?? ''
  if (!signature || !(await verifySignature(secret, body, signature))) {
    return fail('Invalid signature.', 401, 'invalid_signature')
  }

  let payload: JsonRecord
  try {
    payload = JSON.parse(body) as JsonRecord
  } catch {
    return fail('Invalid JSON body.', 400, 'invalid_json')
  }

  const eventName = req.headers.get('x-github-event') ?? ''
  const deliveryId = req.headers.get('x-github-delivery') ?? crypto.randomUUID()
  const repository = asRecord(payload.repository)
  const expectedRepo = Deno.env.get('GITHUB_REPO')
  if (expectedRepo && stringOrNull(repository.full_name) !== expectedRepo) {
    return json({ ok: true, ignored: true, reason: 'repository_mismatch' })
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: existing, error: existingError } = await supabase
    .from('github_deliveries')
    .select('delivery_id')
    .eq('delivery_id', deliveryId)
    .maybeSingle()
  if (existingError) {
    console.error('github-webhook delivery lookup failed', existingError)
    return fail('Could not check delivery.', 500, 'delivery_lookup')
  }
  if (existing) {
    return json({ ok: true, duplicate: true, delivery_id: deliveryId })
  }

  try {
    if (eventName === 'ping') {
      const { error } = await supabase.from('github_deliveries').insert({
        delivery_id: deliveryId,
        event: eventName,
        action: 'ping',
        task_id: null,
      })
      if (error) throw error
      return json({ ok: true, event: 'ping', zen: stringOrNull(payload.zen) })
    }

    let result: { taskId: string | null; action: string | null }
    if (eventName === 'pull_request') {
      result = await handlePullRequest(supabase, payload)
    } else if (eventName === 'check_suite' || eventName === 'workflow_run' || eventName === 'check_run') {
      result = await handleCi(supabase, payload, eventName)
    } else {
      result = { taskId: null, action: 'ignored_event' }
    }

    const { error } = await supabase.from('github_deliveries').insert({
      delivery_id: deliveryId,
      event: eventName,
      action: result.action,
      task_id: result.taskId,
    })
    if (error) throw error

    return json({
      ok: true,
      event: eventName,
      action: result.action,
      task_id: result.taskId,
      matched: Boolean(result.taskId),
    })
  } catch (cause) {
    console.error('github-webhook error', cause)
    return fail(cause instanceof Error ? cause.message : 'Webhook processing failed.', 500, 'server_error')
  }
})
