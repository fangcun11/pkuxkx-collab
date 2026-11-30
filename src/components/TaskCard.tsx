import { Link } from 'react-router-dom'
import { Icon } from './Icon'
import { AgentBadge, CiStatusBadge, PriorityBadge, RoleBadge } from './Badges'
import { isLeaseExpired, type Task } from '../lib/types'
import { formatDateTime, timeAgo, truncate } from '../lib/format'

export function TaskCard({ task }: { task: Task }) {
  const expired = isLeaseExpired(task)
  return (
    <Link to={`/task/${task.id}`} className={`task-card task-card--${task.status}`}>
      <div className="task-card__top">
        <RoleBadge role={task.role} />
        <PriorityBadge priority={task.priority} />
      </div>
      <h3 className="task-card__title">{task.title}</h3>
      <p className="task-card__description">{truncate(task.description, 112)}</p>
      <div className="task-card__meta">
        <AgentBadge agent={task.assignee} />
        {task.branch && (
          <span className="task-card__meta-item">
            <Icon name="git" />
            {task.branch}
          </span>
        )}
        {task.ci_status && <CiStatusBadge status={task.ci_status} />}
      </div>
      <div className="task-card__footer">
        <span className="task-card__meta-item">
          <Icon name="clock" />
          {timeAgo(task.updated_at)}
        </span>
        {expired ? (
          <span className="task-card__warning">租约过期</span>
        ) : task.lease_until && task.status === 'in_progress' ? (
          <span className="task-card__lease">租约至 {formatDateTime(task.lease_until)}</span>
        ) : null}
      </div>
    </Link>
  )
}
