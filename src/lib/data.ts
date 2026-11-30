import type { Session } from '@supabase/supabase-js'
import { appBaseUrl, isSupabaseConfigured, supabase } from './supabase'
import {
  demoAddMessage,
  demoCreateTask,
  demoLoad,
  demoReset,
  demoUpdateTask,
} from './demo'
import type {
  Message,
  MessageKind,
  NewTaskInput,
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
