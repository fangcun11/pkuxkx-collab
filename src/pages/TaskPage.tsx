import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useCollab } from '../lib/collab-context'
import { EmptyState } from '../components/EmptyState'
import { Icon } from '../components/Icon'
import { AgentBadge, CiStatusBadge, PriorityBadge, PrStateBadge, RoleBadge, StatusBadge } from '../components/Badges'
import {
  MESSAGE_KINDS,
  MESSAGE_KIND_LABELS,
  PRIORITIES,
  PRIORITY_LABELS,
  STATUSES,
  STATUS_LABELS,
  isLeaseExpired,
  type MessageKind,
  type TaskPriority,
  type TaskStatus,
} from '../lib/types'
import { formatDateTime, shortSha, timeAgo } from '../lib/format'

export function TaskPage() {
  const { taskId } = useParams()
  const { snapshot, busy, updateTask, addMessage, reviewTask, isOwner } = useCollab()
  const task = snapshot.tasks.find((item) => item.id === taskId)
  const [body, setBody] = useState('')
  const [kind, setKind] = useState<MessageKind>('comment')
  const [branch, setBranch] = useState('')
  const [prUrl, setPrUrl] = useState('')
  const [priority, setPriority] = useState<TaskPriority>('normal')
  const [reviewNote, setReviewNote] = useState('')
  const [savingMeta, setSavingMeta] = useState(false)

  useEffect(() => {
    if (!task) return
    setBranch(task.branch ?? '')
    setPrUrl(task.pr_url ?? '')
    setPriority(task.priority)
  }, [task?.id])

  const messages = useMemo(
    () => snapshot.messages.filter((message) => message.task_id === taskId),
    [snapshot.messages, taskId],
  )
  const handoffs = useMemo(
    () => snapshot.handoffs.filter((handoff) => handoff.task_id === taskId),
    [snapshot.handoffs, taskId],
  )
  const events = useMemo(
    () => snapshot.events.filter((event) => event.task_id === taskId).slice(0, 8),
    [snapshot.events, taskId],
  )

  if (!task) {
    return (
      <EmptyState
        title="任务不存在"
        hint="它可能已被删除，或链接已经过期。"
        action={<Link className="button button--primary" to="/">回到任务板</Link>}
      />
    )
  }

  const submitMessage = async (event: FormEvent) => {
    event.preventDefault()
    if (!body.trim()) return
    try {
      await addMessage(task.id, body.trim(), kind)
      setBody('')
    } catch {
      // Error is surfaced by the provider toast.
    }
  }

  const saveMeta = async (event: FormEvent) => {
    event.preventDefault()
    setSavingMeta(true)
    try {
      await updateTask(task.id, {
        branch: branch.trim() || null,
        pr_url: prUrl.trim() || null,
        priority,
      })
    } finally {
      setSavingMeta(false)
    }
  }

  const changeStatus = async (status: TaskStatus) => {
    if (status === task.status) return
    try {
      await updateTask(task.id, { status })
    } catch {
      // Error is surfaced by the provider toast.
    }
  }

  const submitReview = async (decision: 'approve' | 'return') => {
    try {
      await reviewTask(task.id, decision, reviewNote)
      setReviewNote('')
    } catch {
      // Error is surfaced by the provider toast.
    }
  }

  return (
    <div className="task-page">
      <Link to="/" className="back-link">
        <span className="back-link__arrow">←</span>
        返回任务板
      </Link>

      <header className="task-head">
        <div className="task-head__meta">
          <RoleBadge role={task.role} />
          <StatusBadge status={task.status} />
          <PriorityBadge priority={task.priority} />
          {task.pr_state && <PrStateBadge state={task.pr_state} />}
          {task.ci_status && <CiStatusBadge status={task.ci_status} />}
          {isLeaseExpired(task) && <span className="inline-warning">租约已过期</span>}
        </div>
        <h1>{task.title}</h1>
        <div className="task-head__sub">
          <span>创建于 {formatDateTime(task.created_at)}</span>
          <span>更新于 {timeAgo(task.updated_at)}</span>
          {task.pr_number && <span>PR #{task.pr_number}</span>}
          <span>ID {task.id.slice(0, 8)}</span>
        </div>
      </header>

      <div className="task-layout">
        <div className="task-main">
          <section className="panel">
            <div className="panel__head">
              <h2>任务说明</h2>
            </div>
            <p className="task-description">{task.description || '没有补充说明。'}</p>
          </section>

          <section className="panel">
            <div className="panel__head">
              <h2>消息</h2>
              <span className="panel__count">{messages.length}</span>
            </div>
            <div className="message-list">
              {messages.length === 0 && <p className="muted">还没有消息。</p>}
              {messages.map((message) => (
                <article className={`message message--${message.kind}`} key={message.id}>
                  <div className="message__head">
                    <span className="message__author">{message.author_name}</span>
                    <span className={`message__kind message__kind--${message.kind}`}>
                      {MESSAGE_KIND_LABELS[message.kind]}
                    </span>
                    <span className="message__time">{timeAgo(message.created_at)}</span>
                  </div>
                  <p className="message__body">{message.body}</p>
                </article>
              ))}
            </div>

            <form className="message-form" onSubmit={submitMessage}>
              <textarea
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder="写一条消息、阻塞说明或交接备注"
                rows={3}
              />
              <div className="message-form__actions">
                <select value={kind} onChange={(event) => setKind(event.target.value as MessageKind)} aria-label="消息类型">
                  {MESSAGE_KINDS.map((item) => (
                    <option key={item} value={item}>{MESSAGE_KIND_LABELS[item]}</option>
                  ))}
                </select>
                <button className="button button--primary" type="submit" disabled={busy || !body.trim()}>
                  <Icon name="send" />
                  发送
                </button>
              </div>
            </form>
          </section>

          {handoffs.length > 0 && (
            <section className="panel">
              <div className="panel__head">
                <h2>交接记录</h2>
              </div>
              <div className="handoff-list">
                {handoffs.map((handoff) => (
                  <article className="handoff" key={handoff.id}>
                    <div className="handoff__head">
                      <span>交接单</span>
                      <span className="muted">{formatDateTime(handoff.created_at)}</span>
                    </div>
                    <p>{handoff.summary}</p>
                    <dl className="handoff__grid">
                      <div><dt>分支</dt><dd>{handoff.branch ?? '—'}</dd></div>
                      <div><dt>HEAD</dt><dd><code>{shortSha(handoff.head_sha)}</code></dd></div>
                      <div>
                        <dt>PR</dt>
                        <dd>{handoff.pr_url ? <a href={handoff.pr_url} target="_blank" rel="noreferrer">打开</a> : '—'}</dd>
                      </div>
                    </dl>
                    {Object.keys(handoff.checks).length > 0 && (
                      <div className="check-row">
                        {Object.entries(handoff.checks).map(([key, value]) => (
                          <span className="check-chip" key={key}>{key}: {String(value)}</span>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>

        <aside className="task-side">
          <section className="panel panel--tight">
            <div className="panel__head">
              <h2>状态</h2>
            </div>
            <div className="status-actions">
              {STATUSES.map((status) => {
                const completionLocked = status === 'done' && task.status !== 'done'
                return (
                  <button
                    key={status}
                    type="button"
                    className={`status-action${task.status === status ? ' status-action--active' : ''}`}
                    onClick={() => void changeStatus(status)}
                    disabled={busy || completionLocked}
                    title={completionLocked ? '请先把任务提交审阅，由审阅人通过后完成' : undefined}
                  >
                    <span className={`status-dot status-dot--${status}`} />
                    {STATUS_LABELS[status]}
                  </button>
                )
              })}
            </div>
            {task.status !== 'done' && (
              <p className="status-actions__hint">“已完成”需先进入待审阅，由审阅人通过。</p>
            )}
          </section>

          {task.status === 'review' && (
            <section className="panel panel--tight review-panel">
              <div className="panel__head">
                <h2>审阅</h2>
                <span className="panel__count">{isOwner ? '待处理' : '等待主控'}</span>
              </div>
              <p className="review-panel__hint">
                {isOwner
                  ? '核对交接、PR 和 CI 结果后再处理。通过会直接完成，退回会回到进行中。'
                  : '任务已提交审阅，只有主控可以通过或退回。'}
              </p>
              {isOwner && (
                <>
                  <textarea
                    className="review-panel__note"
                    value={reviewNote}
                    onChange={(event) => setReviewNote(event.target.value)}
                    placeholder="审阅备注（可选，退回时建议写清原因）"
                    rows={3}
                  />
                  <div className="review-panel__actions">
                    <button
                      className="button button--primary button--full"
                      type="button"
                      onClick={() => void submitReview('approve')}
                      disabled={busy}
                    >
                      通过并完成
                    </button>
                    <button
                      className="button button--danger button--full"
                      type="button"
                      onClick={() => void submitReview('return')}
                      disabled={busy}
                    >
                      退回重做
                    </button>
                  </div>
                </>
              )}
            </section>
          )}

          {task.reviewed_at && task.status !== 'review' && (
            <section className="panel panel--tight review-result">
              <div className="panel__head">
                <h2>审阅记录</h2>
              </div>
              <p>
                <strong>{task.reviewed_by_name ?? '成员'}</strong>
                <span className="muted"> · {timeAgo(task.reviewed_at)}</span>
              </p>
              {task.review_note && <p className="review-result__note">{task.review_note}</p>}
            </section>
          )}

          <section className="panel panel--tight">
            <div className="panel__head">
              <h2>执行信息</h2>
            </div>
            <dl className="meta-list">
              <div>
                <dt>负责人</dt>
                <dd><AgentBadge agent={task.assignee} /></dd>
              </div>
              <div>
                <dt>角色</dt>
                <dd>{task.role}</dd>
              </div>
              <div>
                <dt>租约</dt>
                <dd>{task.lease_until ? formatDateTime(task.lease_until) : '未领取'}</dd>
              </div>
              <div>
                <dt>分支</dt>
                <dd>{task.branch ? <code>{task.branch}</code> : '—'}</dd>
              </div>
              <div>
                <dt>PR</dt>
                <dd>{task.pr_url ? <a href={task.pr_url} target="_blank" rel="noreferrer">打开 PR</a> : '—'}</dd>
              </div>
              <div>
                <dt>PR 状态</dt>
                <dd>{task.pr_state ? <PrStateBadge state={task.pr_state} /> : '—'}</dd>
              </div>
              <div>
                <dt>CI</dt>
                <dd>
                  {task.ci_status ? (
                    task.ci_url ? (
                      <a href={task.ci_url} target="_blank" rel="noreferrer" className="ci-link">
                        <CiStatusBadge status={task.ci_status} />
                      </a>
                    ) : (
                      <CiStatusBadge status={task.ci_status} />
                    )
                  ) : '—'}
                </dd>
              </div>
              <div>
                <dt>审阅人</dt>
                <dd>{task.reviewed_at ? `${task.reviewed_by_name ?? '成员'} · ${timeAgo(task.reviewed_at)}` : '—'}</dd>
              </div>
            </dl>
          </section>

          <section className="panel panel--tight">
            <div className="panel__head">
              <h2>更新字段</h2>
            </div>
            <form className="form form--compact" onSubmit={saveMeta}>
              <label className="field">
                <span>优先级</span>
                <select value={priority} onChange={(event) => setPriority(event.target.value as TaskPriority)}>
                  {PRIORITIES.map((item) => <option key={item} value={item}>{PRIORITY_LABELS[item]}</option>)}
                </select>
              </label>
              <label className="field">
                <span>分支</span>
                <input value={branch} onChange={(event) => setBranch(event.target.value)} placeholder="feat/xxx" />
              </label>
              <label className="field">
                <span>PR 链接</span>
                <input value={prUrl} onChange={(event) => setPrUrl(event.target.value)} placeholder="https://github.com/..." />
              </label>
              <button className="button button--primary button--full" type="submit" disabled={busy || savingMeta}>
                {savingMeta ? '保存中…' : '保存字段'}
              </button>
            </form>
          </section>

          <section className="panel panel--tight">
            <div className="panel__head">
              <h2>最近事件</h2>
            </div>
            <ol className="event-list">
              {events.length === 0 && <li className="muted">暂无事件</li>}
              {events.map((event) => (
                <li key={event.id}>
                  <span className="event-list__dot" />
                  <div>
                    <div className="event-list__action">{event.action}</div>
                    <div className="event-list__meta">{event.actor} · {timeAgo(event.created_at)}</div>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="agent-callout">
            <Icon name="bot" />
            <div>
              <strong>交给 Agent</strong>
              <p>用任务 ID 领取、更新状态或写交接。接口说明在「接口」页。</p>
              <Link to="/api" className="text-link">查看调用方式</Link>
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}
