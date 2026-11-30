import type { Session } from '@supabase/supabase-js'
import { appBaseUrl, isSupabaseConfigured, supabase, supabaseAnonKey, supabaseUrl } from './supabase'
import {
  demoAddMessage,
  demoCreateAgent,
  demoCreateTask,
  demoLoad,
  demoReset,
  demoReviewTask,
  demoUpdateTask,
} from './demo'
import type {
  AgentKind,
  Member,
  Message,
  MessageKind,
  NewTaskInput,
  Profile,
  Role,
  Snapshot,
  Task,
  TaskPatch,
} from './types'

export const mode: 'demo' | 'live' = isSupabaseConfigured ? 'live' : 'demo'

export function displayName(session: Session | null): string {
  if (!session) return '演示访客'
  const meta = session.user.user_metadata as Record<string, unknown> | undefined
  return (
    (meta?.user_name as string | undefined) ||
    (meta?.preferred_username as string | undefined) ||
    (meta?.full_name as string | undefined) ||
    session.user.email?.split('@')[0] ||
    '已登录成员'
  )
}

export async function loadSnapshot(): Promise<Snapshot> {
  if (!supabase) return demoLoad()

  const [tasks, agents, messages, handoffs, events] = await Promise.all([
    supabase
      .from('tasks')
      .select('*, assignee:agents(*)')
      .order('updated_at', { ascending: false }),
    supabase.from('agents').select('*').order('name'),
    supabase.from('messages').select('*').order('created_at', { ascending: true }).limit(600),
    supabase.from('handoffs').select('*').order('created_at', { ascending: false }).limit(120),
    supabase.from('events').select('*').order('created_at', { ascending: false }).limit(120),
  ])

  const firstError =
    tasks.error || agents.error || messages.error || handoffs.error || events.error
  if (firstError) throw new Error(firstError.message)

  return {
    tasks: (tasks.data ?? []) as Task[],
    agents: agents.data ?? [],
    messages: (messages.data ?? []) as Message[],
    handoffs: handoffs.data ?? [],
    events: events.data ?? [],
  }
}

export async function loadProfile(session: Session | null): Promise<Profile | null> {
  if (!supabase || !session) return null
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, display_name, role, status, created_at')
    .eq('id', session.user.id)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return (data as Profile | null) ?? null
}

async function callFunction<T>(
  name: string,
  body: Record<string, unknown>,
  useSession = false,
): Promise<T> {
  if (!isSupabaseConfigured) throw new Error('尚未配置 Supabase')

  let token = supabaseAnonKey
  if (useSession) {
    const { data } = await supabase!.auth.getSession()
    token = data.session?.access_token ?? supabaseAnonKey
  }

  const response = await fetch(`${supabaseUrl}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  })

  const payload = await response.json().catch(() => ({})) as {
    ok?: boolean
    error?: { message?: string }
  }
  if (!response.ok || !payload.ok) {
    throw new Error(payload.error?.message || '请求失败')
  }
  return payload as T
}

export async function signInWithMember(username: string, password: string): Promise<void> {
  if (!supabase) throw new Error('尚未配置 Supabase')
  const result = await callFunction<{ token_hash: string }>('member-login', { username, password })
  const { error } = await supabase.auth.verifyOtp({ token_hash: result.token_hash, type: 'magiclink' })
  if (error) throw new Error(error.message)
}

export async function bootstrapOwner(
  username: string,
  password: string,
  displayName: string,
): Promise<void> {
  await callFunction('member-bootstrap', { username, password, displayName })
}

export async function setMyPassword(username: string, password: string): Promise<void> {
  await callFunction('member-self', { action: 'set_password', username, password }, true)
}

export async function listMembers(): Promise<Member[]> {
  const result = await callFunction<{ members: Member[] }>('member-admin', { action: 'list' }, true)
  return result.members
}

export async function createMember(
  username: string,
  displayName: string,
  role: 'owner' | 'member',
): Promise<{ member: Member; password: string }> {
  return callFunction('member-admin', { action: 'create', username, displayName, role }, true)
}

export async function resetMemberPassword(userId: string): Promise<string> {
  const result = await callFunction<{ password: string }>('member-admin', { action: 'reset', userId }, true)
  return result.password
}

export async function unlockMember(userId: string): Promise<void> {
  await callFunction('member-admin', { action: 'unlock', userId }, true)
}

export async function setMemberStatus(userId: string, status: 'active' | 'disabled'): Promise<void> {
  await callFunction('member-admin', { action: status === 'active' ? 'enable' : 'disable', userId }, true)
}

export async function createAgent(
  name: string,
  role: Role,
  kind: AgentKind,
): Promise<{ agent_id: string; api_key: string }> {
  if (!supabase) return demoCreateAgent(name, role, kind)

  const { data, error } = await supabase.rpc('create_agent', {
    p_name: name,
    p_role: role,
    p_kind: kind,
  })

  if (error) throw new Error(error.message)
  const row = (Array.isArray(data) ? data[0] : data) as
    | { agent_id: string; api_key: string }
    | undefined
  if (!row?.api_key) throw new Error('创建 Agent 失败：没有返回 key')
  return row
}

export async function createTask(input: NewTaskInput, session: Session | null): Promise<Task> {
  if (!supabase) return demoCreateTask(input)

  const { data, error } = await supabase
    .from('tasks')
    .insert({
      title: input.title,
      description: input.description,
      role: input.role,
      priority: input.priority,
      branch: input.branch || null,
      pr_url: input.pr_url || null,
      status: 'ready',
      created_by: session?.user.id ?? null,
    })
    .select('*, assignee:agents(*)')
    .single()

  if (error) throw new Error(error.message)
  return data as Task
}

export async function updateTask(
  id: string,
  patch: TaskPatch,
  session: Session | null,
): Promise<Task> {
  if (!supabase) return demoUpdateTask(id, patch, `human:${displayName(session)}`)

  const { data, error } = await supabase
    .from('tasks')
    .update(patch)
    .eq('id', id)
    .select('*, assignee:agents(*)')
    .single()

  if (error) throw new Error(error.message)
  return data as Task
}

export async function reviewTask(
  id: string,
  decision: 'approve' | 'return',
  note: string,
  session: Session | null,
): Promise<Task> {
  if (!supabase) {
    return demoReviewTask(id, decision, note, displayName(session))
  }

  const { data, error } = await supabase.rpc('review_task', {
    p_task_id: id,
    p_decision: decision,
    p_note: note.trim() || null,
  })

  if (error) throw new Error(error.message)
  const row = (Array.isArray(data) ? data[0] : data) as Task | null
  if (!row) throw new Error('审阅失败：服务端没有返回任务')

  // The RPC returns the raw task row; load the assignee relation for the UI.
  const { data: full, error: fullError } = await supabase
    .from('tasks')
    .select('*, assignee:agents(*)')
    .eq('id', id)
    .single()

  if (fullError) throw new Error(fullError.message)
  return full as Task
}

export async function addMessage(
  taskId: string,
  body: string,
  kind: MessageKind,
  session: Session | null,
): Promise<Message> {
  if (!supabase) return demoAddMessage(taskId, body, kind, displayName(session))

  const { data, error } = await supabase
    .from('messages')
    .insert({
      task_id: taskId,
      body,
      kind,
      author_id: session?.user.id ?? null,
      author_name: displayName(session),
    })
    .select('*')
    .single()

  if (error) throw new Error(error.message)
  return data as Message
}

export async function resetDemo(): Promise<Snapshot> {
  return demoReset()
}

export async function getSession(): Promise<Session | null> {
  if (!supabase) return null
  const { data, error } = await supabase.auth.getSession()
  if (error) throw new Error(error.message)
  return data.session
}

export function onAuthChange(callback: (session: Session | null) => void): () => void {
  if (!supabase) return () => {}
  const { data } = supabase.auth.onAuthStateChange((_event, session) => callback(session))
  return () => data.subscription.unsubscribe()
}

export async function signInWithGitHub(): Promise<void> {
  if (!supabase) throw new Error('尚未配置 Supabase')
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'github',
    options: { redirectTo: appBaseUrl },
  })
  if (error) throw new Error(error.message)
}

export async function signInWithEmail(email: string): Promise<void> {
  if (!supabase) throw new Error('尚未配置 Supabase')
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: appBaseUrl },
  })
  if (error) throw new Error(error.message)
}

export async function signOut(): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.auth.signOut()
  if (error) throw new Error(error.message)
}

export function subscribeToChanges(onChange: () => void): () => void {
  const client = supabase
  if (!client) return () => {}
  const channel = client
    .channel('collab-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'handoffs' }, onChange)
    .subscribe()
  return () => {
    void client.removeChannel(channel)
  }
}
