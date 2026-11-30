import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const STATUSES = new Set(['ready', 'in_progress', 'review', 'done', 'blocked'])
const MESSAGE_KINDS = new Set(['comment', 'status', 'blocker', 'handoff'])

type JsonRecord = Record<string, unknown>

type AgentRow = {
  id: string
  name: string
  role: string
  kind: string
  status: string
  api_key_hash: string | null
  api_key_prefix: string
  last_seen_at: string | null
  created_at: string
}

function corsHeaders(req: Request): Record<string, string> {
  const configured = (Deno.env.get('APP_ORIGIN') ?? '*').split(',').map((item) => item.trim()).filter(Boolean)
  const origin = req.headers.get('origin') ?? ''
  const allowOrigin = configured.includes('*') || configured.length === 0
    ? '*'
    : (configured.includes(origin) ? origin : configured[0])

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'content-type, x-agent-key',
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

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function publicAgent(agent: AgentRow): Omit<AgentRow, 'api_key_hash'> {
  const { api_key_hash: _hidden, ...safe } = agent
  return safe
}

function stringOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  return text ? text : null
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req)

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors })
  }
  if (req.method !== 'POST') {
    return fail('Only POST is supported.', 405, cors, 'method_not_allowed')
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) {
    return fail('Supabase runtime is not configured.', 500, cors, 'server_config')
  }

  const key = req.headers.get('x-agent-key')?.trim()
  if (!key) {
    return fail('Missing x-agent-key header.', 401, cors, 'missing_key')
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  try {
    const keyHash = await sha256Hex(key)
    const { data: agent, error: agentError } = await supabase
      .from('agents')
      .select('*')
      .eq('api_key_hash', keyHash)
      .eq('status', 'active')
      .maybeSingle()

    if (agentError) throw agentError
    if (!agent) {
      return fail('Invalid or inactive agent key.', 401, cors, 'invalid_key')
    }

    const typedAgent = agent as AgentRow
    const body = (await req.json().catch(() => ({}))) as JsonRecord
    const action = String(body.action ?? '')

    if (!action) {
      return fail('Missing action.', 400, cors, 'missing_action')
    }

    // Touch activity without blocking the actual operation.
    void supabase
      .from('agents')
      .update({ last_seen_at: new Date().toISOString() })
      .eq('id', typedAgent.id)
      .then(() => undefined)

    if (action === 'me') {
      const { data: leased } = await supabase
        .from('tasks')
        .select('id,title,status,priority,role,lease_until,updated_at')
        .eq('assignee_agent_id', typedAgent.id)
        .eq('status', 'in_progress')
        .order('updated_at', { ascending: false })

      return json({ ok: true, data: { agent: publicAgent(typedAgent), leased: leased ?? [] } }, 200, cors)
    }

    if (action === 'tasks.list') {
      let query = supabase
        .from('tasks')
        .select('*, assignee:agents(id,name,role,kind,status)')
        .order('updated_at', { ascending: false })
        .limit(200)

      if (body.status && STATUSES.has(String(body.status))) {
        query = query.eq('status', String(body.status))
      }
      if (body.role) {
        query = query.eq('role', String(body.role))
      }
      if (body.assignee === 'me') {
        query = query.eq('assignee_agent_id', typedAgent.id)
      }

      const { data, error } = await query
      if (error) throw error
      return json({ ok: true, data: data ?? [] }, 200, cors)
    }

    if (action === 'task.get') {
      const taskId = stringOrNull(body.task_id)
      if (!taskId) return fail('Missing task_id.', 400, cors, 'missing_task_id')

      const { data: task, error: taskError } = await supabase
        .from('tasks')
        .select('*, assignee:agents(id,name,role,kind,status)')
        .eq('id', taskId)
        .maybeSingle()
      if (taskError) throw taskError
      if (!task) return fail('Task not found.', 404, cors, 'task_not_found')

      const [{ data: messages }, { data: handoffs }] = await Promise.all([
        supabase.from('messages').select('*').eq('task_id', taskId).order('created_at', { ascending: true }),
        supabase.from('handoffs').select('*').eq('task_id', taskId).order('created_at', { ascending: false }),
      ])

      return json({ ok: true, data: { task, messages: messages ?? [], handoffs: handoffs ?? [] } }, 200, cors)
    }

    if (action === 'claim') {
      const role = stringOrNull(body.role) ?? typedAgent.role
      const leaseSeconds = Number(body.lease_seconds ?? 1800)

      const { data, error } = await supabase.rpc('claim_task', {
        p_agent_id: typedAgent.id,
        p_role: role,
        p_lease_seconds: Number.isFinite(leaseSeconds) ? Math.trunc(leaseSeconds) : 1800,
      })
      if (error) throw error

      const task = Array.isArray(data) ? data[0] ?? null : null
      return json({ ok: true, data: { task } }, 200, cors)
    }

    if (action === 'heartbeat') {
      const taskId = stringOrNull(body.task_id)
      if (!taskId) return fail('Missing task_id.', 400, cors, 'missing_task_id')

      const { data, error } = await supabase.rpc('heartbeat_task', {
        p_task_id: taskId,
        p_agent_id: typedAgent.id,
        p_lease_seconds: Math.trunc(Number(body.lease_seconds ?? 1800)),
      })
      if (error) throw error
      return json({ ok: true, data }, 200, cors)
    }

    if (action === 'release') {
      const taskId = stringOrNull(body.task_id)
      if (!taskId) return fail('Missing task_id.', 400, cors, 'missing_task_id')

      const { data, error } = await supabase.rpc('release_task', {
        p_task_id: taskId,
        p_agent_id: typedAgent.id,
      })
      if (error) throw error
      return json({ ok: true, data }, 200, cors)
    }

    if (action === 'task.status') {
      const taskId = stringOrNull(body.task_id)
      const status = stringOrNull(body.status)
      if (!taskId) return fail('Missing task_id.', 400, cors, 'missing_task_id')
      if (!status || !STATUSES.has(status)) {
        return fail('status must be ready, in_progress, review, done or blocked.', 400, cors, 'bad_status')
      }

      const { data: task, error: taskError } = await supabase
        .from('tasks')
        .select('id,assignee_agent_id,status')
        .eq('id', taskId)
        .maybeSingle()
      if (taskError) throw taskError
      if (!task) return fail('Task not found.', 404, cors, 'task_not_found')
      if (task.assignee_agent_id && task.assignee_agent_id !== typedAgent.id) {
        return fail('Task is leased to another agent.', 409, cors, 'task_leased')
      }

      const patch: JsonRecord = { status }
      if (body.branch !== undefined) patch.branch = stringOrNull(body.branch)
      if (body.pr_url !== undefined) patch.pr_url = stringOrNull(body.pr_url)
      if (status === 'in_progress') patch.assignee_agent_id = typedAgent.id
      if (status === 'ready') {
        patch.assignee_agent_id = null
        patch.lease_until = null
      }
      if (status === 'review' || status === 'done' || status === 'blocked') {
        patch.lease_until = null
      }

      const { data: updated, error: updateError } = await supabase
        .from('tasks')
        .update(patch)
        .eq('id', taskId)
        .select('*, assignee:agents(id,name,role,kind,status)')
        .single()
      if (updateError) throw updateError

      await supabase.from('events').insert({
        task_id: taskId,
        actor: `agent:${typedAgent.id}`,
        action: 'task.status',
        detail: { from: task.status, to: status, agent: typedAgent.name },
      })

      return json({ ok: true, data: updated }, 200, cors)
    }

    if (action === 'task.message') {
      const taskId = stringOrNull(body.task_id)
      const text = stringOrNull(body.body)
      const kind = stringOrNull(body.kind) ?? 'comment'
      if (!taskId) return fail('Missing task_id.', 400, cors, 'missing_task_id')
      if (!text) return fail('Missing body.', 400, cors, 'missing_body')
      if (!MESSAGE_KINDS.has(kind)) {
        return fail('kind must be comment, status, blocker or handoff.', 400, cors, 'bad_kind')
      }

      const { data, error } = await supabase
        .from('messages')
        .insert({
          task_id: taskId,
          agent_id: typedAgent.id,
          author_name: typedAgent.name,
          body: text,
          kind,
        })
        .select('*')
        .single()
      if (error) throw error

      await supabase.from('events').insert({
        task_id: taskId,
        actor: `agent:${typedAgent.id}`,
        action: `message.${kind}`,
        detail: { agent: typedAgent.name },
      })

      return json({ ok: true, data }, 200, cors)
    }

    if (action === 'task.handoff') {
      const taskId = stringOrNull(body.task_id)
      const summary = stringOrNull(body.summary)
      if (!taskId) return fail('Missing task_id.', 400, cors, 'missing_task_id')
      if (!summary) return fail('Missing summary.', 400, cors, 'missing_summary')

      const { data: task, error: taskError } = await supabase
        .from('tasks')
        .select('id,assignee_agent_id,status')
        .eq('id', taskId)
        .maybeSingle()
      if (taskError) throw taskError
      if (!task) return fail('Task not found.', 404, cors, 'task_not_found')
      if (task.assignee_agent_id && task.assignee_agent_id !== typedAgent.id) {
        return fail('Task is leased to another agent.', 409, cors, 'task_leased')
      }

      const checks = body.checks && typeof body.checks === 'object' && !Array.isArray(body.checks)
        ? body.checks as JsonRecord
        : {}
      const branch = stringOrNull(body.branch)
      const prUrl = stringOrNull(body.pr_url)
      const headSha = stringOrNull(body.head_sha)

      const { data: handoff, error: handoffError } = await supabase
        .from('handoffs')
        .insert({
          task_id: taskId,
          agent_id: typedAgent.id,
          summary,
          branch,
          head_sha: headSha,
          pr_url: prUrl,
          checks,
        })
        .select('*')
        .single()
      if (handoffError) throw handoffError

      const nextStatus = STATUSES.has(String(body.status ?? '')) ? String(body.status) : 'review'
      const patch: JsonRecord = {
        status: nextStatus,
        lease_until: null,
      }
      if (branch) patch.branch = branch
      if (prUrl) patch.pr_url = prUrl

      const { data: updated, error: updateError } = await supabase
        .from('tasks')
        .update(patch)
        .eq('id', taskId)
        .select('*, assignee:agents(id,name,role,kind,status)')
        .single()
      if (updateError) throw updateError

      await supabase.from('events').insert({
        task_id: taskId,
        actor: `agent:${typedAgent.id}`,
        action: 'handoff.created',
        detail: {
          agent: typedAgent.name,
          branch,
          head_sha: headSha,
          pr_url: prUrl,
          checks,
          status: nextStatus,
        },
      })

      return json({ ok: true, data: { handoff, task: updated } }, 200, cors)
    }

    return fail(`Unknown action: ${action}`, 400, cors, 'unknown_action')
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'Unexpected server error'
    console.error('agent-api error', cause)
    return fail(message, 500, cors, 'server_error')
  }
})
