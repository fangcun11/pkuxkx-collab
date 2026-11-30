import { useMemo, useState } from 'react'
import { useCollab } from '../lib/collab-context'
import { EmptyState } from '../components/EmptyState'
import { Icon } from '../components/Icon'
import { TaskCard } from '../components/TaskCard'
import { TaskComposer } from '../components/TaskComposer'
import { ROLES, ROLE_LABELS, STATUSES, STATUS_LABELS, type Role, type TaskStatus } from '../lib/types'

const columns: TaskStatus[] = ['ready', 'in_progress', 'review', 'blocked', 'done']

export function BoardPage() {
  const { snapshot, loading } = useCollab()
  const [search, setSearch] = useState('')
  const [role, setRole] = useState<Role | 'all'>('all')
  const [composerOpen, setComposerOpen] = useState(false)

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return snapshot.tasks.filter((task) => {
      if (role !== 'all' && task.role !== role) return false
      if (!query) return true
      return `${task.title} ${task.description} ${task.branch ?? ''}`.toLowerCase().includes(query)
    })
  }, [role, search, snapshot.tasks])

  const byStatus = useMemo(() => {
    const map = new Map<TaskStatus, typeof filtered>()
    for (const status of STATUSES) map.set(status, [])
    for (const task of filtered) map.get(task.status)?.push(task)
    return map
  }, [filtered])

  const counts = useMemo(() => {
    return {
      total: snapshot.tasks.length,
      active: snapshot.tasks.filter((task) => task.status === 'in_progress').length,
      review: snapshot.tasks.filter((task) => task.status === 'review').length,
      done: snapshot.tasks.filter((task) => task.status === 'done').length,
    }
  }, [snapshot.tasks])

  return (
    <div className="board-page">
      <section className="page-intro">
        <div>
          <p className="page-intro__text">任务、租约、PR 和交接记录都放在同一个视图里。</p>
        </div>
        <button className="button button--primary" type="button" onClick={() => setComposerOpen(true)}>
          <Icon name="plus" />
          新建任务
        </button>
      </section>

      <section className="stat-row" aria-label="任务统计">
        <div className="stat">
          <span className="stat__label">全部任务</span>
          <strong className="stat__value">{counts.total}</strong>
        </div>
        <div className="stat">
          <span className="stat__label">进行中</span>
          <strong className="stat__value">{counts.active}</strong>
        </div>
        <div className="stat">
          <span className="stat__label">待审阅</span>
          <strong className="stat__value">{counts.review}</strong>
        </div>
        <div className="stat">
          <span className="stat__label">已完成</span>
          <strong className="stat__value">{counts.done}</strong>
        </div>
      </section>

      <section className="filter-bar">
        <label className="search-box">
          <Icon name="search" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜索标题、说明或分支"
            aria-label="搜索任务"
          />
        </label>
        <label className="select-box">
          <span>角色</span>
          <select value={role} onChange={(event) => setRole(event.target.value as Role | 'all')}>
            <option value="all">全部</option>
            {ROLES.map((item) => (
              <option key={item} value={item}>{ROLE_LABELS[item]}</option>
            ))}
          </select>
        </label>
      </section>

      {loading ? (
        <div className="board-skeleton">
          {columns.map((status) => (
            <div className="board-column" key={status}>
              <div className="board-column__head">
                <span className={`status-badge status-badge--${status}`}><span className="status-badge__dot" />{STATUS_LABELS[status]}</span>
              </div>
              <div className="skeleton-card" />
              <div className="skeleton-card" />
            </div>
          ))}
        </div>
      ) : snapshot.tasks.length === 0 ? (
        <EmptyState
          title="还没有任务"
          hint="新建第一个任务，或让 Agent 通过接口领取。"
          action={<button className="button button--primary" type="button" onClick={() => setComposerOpen(true)}>新建任务</button>}
        />
      ) : (
        <div className="board">
          {columns.map((status) => {
            const items = byStatus.get(status) ?? []
            return (
              <section className={`board-column board-column--${status}`} key={status}>
                <header className="board-column__head">
                  <span className={`status-badge status-badge--${status}`}>
                    <span className="status-badge__dot" />
                    {STATUS_LABELS[status]}
                  </span>
                  <span className="board-column__count">{items.length}</span>
                </header>
                <div className="board-column__body">
                  {items.map((task) => <TaskCard key={task.id} task={task} />)}
                  {items.length === 0 && <div className="board-column__empty">没有任务</div>}
                </div>
              </section>
            )
          })}
        </div>
      )}

      <TaskComposer open={composerOpen} onClose={() => setComposerOpen(false)} />
    </div>
  )
}
