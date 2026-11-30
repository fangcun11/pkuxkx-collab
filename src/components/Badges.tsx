import type { Agent, TaskPriority, TaskStatus } from '../lib/types'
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
