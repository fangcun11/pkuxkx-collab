import type { Agent, CiStatus, PrState, TaskPriority, TaskStatus } from '../lib/types'
import { PRIORITY_LABELS, STATUS_LABELS, roleLabel } from '../lib/types'

export function StatusBadge({ status, compact = false }: { status: TaskStatus; compact?: boolean }) {
  return (
    <span className={`status-badge status-badge--${status}${compact ? ' status-badge--compact' : ''}`}>
      <span className="status-badge__dot" />
      {STATUS_LABELS[status]}
    </span>
  )
}

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  return <span className={`priority-badge priority-badge--${priority}`}>{PRIORITY_LABELS[priority]}</span>
}

export function RoleBadge({ role }: { role: string }) {
  return <span className={`role-badge role-badge--${role}`}>{roleLabel(role)}</span>
}

export function AgentBadge({ agent }: { agent: Agent | null | undefined }) {
  if (!agent) return <span className="muted">未分配</span>
  return (
    <span className="agent-badge">
      <span className="agent-badge__avatar">{agent.name.slice(0, 1)}</span>
      <span>{agent.name}</span>
    </span>
  )
}

const PR_STATE_LABELS: Record<PrState, string> = {
  draft: '草稿 PR',
  open: 'PR 打开',
  merged: 'PR 已合并',
  closed: 'PR 已关闭',
}

const CI_STATUS_LABELS: Record<CiStatus, string> = {
  pending: 'CI 运行中',
  success: 'CI 通过',
  failure: 'CI 失败',
  neutral: 'CI 中性',
  cancelled: 'CI 取消',
}

export function PrStateBadge({ state }: { state: PrState }) {
  return <span className={`pr-state pr-state--${state}`}>{PR_STATE_LABELS[state]}</span>
}

export function CiStatusBadge({ status }: { status: CiStatus }) {
  return (
    <span className={`ci-badge ci-badge--${status}`}>
      <span className="ci-badge__dot" />
      {CI_STATUS_LABELS[status]}
    </span>
  )
}
