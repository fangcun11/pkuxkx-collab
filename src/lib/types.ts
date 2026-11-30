export const ROLES = [
  'core-lpc-runtime',
  'content-canon-data',
  'systems-quests',
  'systems-combat',
  'systems-world',
  'ui-terminal',
  'build-release',
] as const

export type Role = (typeof ROLES)[number]

export const ROLE_LABELS: Record<Role, string> = {
  'core-lpc-runtime': '核心运行时',
  'content-canon-data': '内容与设定',
  'systems-quests': '任务系统',
  'systems-combat': '战斗系统',
  'systems-world': '世界系统',
  'ui-terminal': '界面与终端',
  'build-release': '构建与发布',
}

export const STATUSES = ['ready', 'in_progress', 'review', 'done', 'blocked'] as const
export type TaskStatus = (typeof STATUSES)[number]

export type PrState = 'draft' | 'open' | 'merged' | 'closed'
export type CiStatus = 'pending' | 'success' | 'failure' | 'neutral' | 'cancelled'

export const STATUS_LABELS: Record<TaskStatus, string> = {
  ready: '待领取',
  in_progress: '进行中',
  review: '待审阅',
  done: '已完成',
  blocked: '阻塞',
}

export const PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const
export type TaskPriority = (typeof PRIORITIES)[number]

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: '低',
  normal: '普通',
  high: '高',
  urgent: '紧急',
}

export const MESSAGE_KINDS = ['comment', 'status', 'blocker', 'handoff'] as const
export type MessageKind = (typeof MESSAGE_KINDS)[number]

export const MESSAGE_KIND_LABELS: Record<MessageKind, string> = {
  comment: '留言',
  status: '状态',
  blocker: '阻塞',
  handoff: '交接',
}

export type AgentKind = 'human' | 'external' | 'internal'

export interface Agent {
  id: string
  name: string
  role: Role
  kind: AgentKind
  status: 'active' | 'paused' | 'retired'
  api_key_prefix: string
  last_seen_at: string | null
  created_at: string
}

export interface Profile {
  id: string
  username: string | null
  display_name: string | null
  role: 'owner' | 'member'
  status: 'active' | 'disabled'
  created_at: string
}

export interface MemberCredentialsSummary {
  user_id: string
  username: string
  failed_count: number
  locked_at: string | null
  locked_until: string | null
  permanent_lock: boolean
  lock_count: number
  last_login_at: string | null
  must_change_password: boolean
}

export interface Member extends Profile {
  credentials: MemberCredentialsSummary | null
}

export interface Task {
  id: string
  title: string
  description: string
  role: Role
  status: TaskStatus
  priority: TaskPriority
  branch: string | null
  pr_url: string | null
  assignee_agent_id: string | null
  lease_until: string | null
  reviewed_by?: string | null
  reviewed_by_name?: string | null
  reviewed_at?: string | null
  review_note?: string | null
  pr_state?: PrState | null
  pr_number?: number | null
  pr_title?: string | null
  pr_updated_at?: string | null
  ci_status?: CiStatus | null
  ci_url?: string | null
  ci_updated_at?: string | null
  created_at: string
  updated_at: string
  assignee?: Agent | null
}

export interface Message {
  id: string
  task_id: string
  agent_id: string | null
  author_id: string | null
  author_name: string
  body: string
  kind: MessageKind
  created_at: string
}

export interface Handoff {
  id: string
  task_id: string
  agent_id: string | null
  summary: string
  branch: string | null
  head_sha: string | null
  pr_url: string | null
  checks: Record<string, unknown>
  created_at: string
}

export interface CollabEvent {
  id: string
  task_id: string | null
  actor: string
  action: string
  detail: Record<string, unknown>
  created_at: string
}

export interface Snapshot {
  tasks: Task[]
  agents: Agent[]
  messages: Message[]
  handoffs: Handoff[]
  events: CollabEvent[]
}

export interface NewTaskInput {
  title: string
  description: string
  role: Role
  priority: TaskPriority
  branch?: string
  pr_url?: string
}

export interface TaskPatch {
  status?: TaskStatus
  priority?: TaskPriority
  branch?: string | null
  pr_url?: string | null
  assignee_agent_id?: string | null
  lease_until?: string | null
}

export function roleLabel(role: string): string {
  return ROLE_LABELS[role as Role] ?? role
}

export function statusLabel(status: string): string {
  return STATUS_LABELS[status as TaskStatus] ?? status
}

export function priorityLabel(priority: string): string {
  return PRIORITY_LABELS[priority as TaskPriority] ?? priority
}

export function isLeaseExpired(task: Task): boolean {
  if (!task.lease_until || task.status !== 'in_progress') return false
  return new Date(task.lease_until).getTime() < Date.now()
}
