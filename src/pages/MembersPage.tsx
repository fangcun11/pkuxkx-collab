import { useEffect, useState, type FormEvent } from 'react'
import { useCollab } from '../lib/collab-context'
import { Modal } from '../components/Modal'
import { Icon } from '../components/Icon'
import { formatDateTime, timeAgo } from '../lib/format'
import {
  createMember,
  listMembers,
  resetMemberPassword,
  setMemberStatus,
  unlockMember,
} from '../lib/data'
import type { Member } from '../lib/types'

function lockedLabel(member: Member): string | null {
  const credentials = member.credentials
  if (!credentials) return null
  if (credentials.permanent_lock) return '锁定，需主控解锁'
  if (credentials.locked_until && new Date(credentials.locked_until).getTime() > Date.now()) {
    return `锁定至 ${formatDateTime(credentials.locked_until)}`
  }
  return null
}

export function MembersPage() {
  const { isOwner, setMyPassword: saveMyPassword } = useCollab()
  const [members, setMembers] = useState<Member[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [createName, setCreateName] = useState('')
  const [createDisplay, setCreateDisplay] = useState('')
  const [createRole, setCreateRole] = useState<'member' | 'owner'>('member')
  const [created, setCreated] = useState<{ username: string; password: string } | null>(null)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [myUsername, setMyUsername] = useState('')
  const [myPassword, setMyPassword] = useState('')
  const [myConfirm, setMyConfirm] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      setMembers(await listMembers())
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '加载成员失败')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (isOwner) void load()
    else setLoading(false)
  }, [isOwner])

  const create = async (event: FormEvent) => {
    event.preventDefault()
    setFormError(null)
    try {
      const result = await createMember(createName.trim(), createDisplay.trim() || createName.trim(), createRole)
      setCreated({ username: result.member.username ?? createName.trim(), password: result.password })
      setCreateName('')
      setCreateDisplay('')
      setCreateOpen(false)
      await load()
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : '创建失败')
    }
  }

  const reset = async (member: Member) => {
    setBusyId(member.id)
    setError(null)
    try {
      const password = await resetMemberPassword(member.id)
      setCreated({ username: member.username ?? member.display_name ?? member.id, password })
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '重置失败')
    } finally {
      setBusyId(null)
    }
  }

  const unlock = async (member: Member) => {
    setBusyId(member.id)
    setError(null)
    try {
      await unlockMember(member.id)
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '解锁失败')
    } finally {
      setBusyId(null)
    }
  }

  const toggleStatus = async (member: Member) => {
    setBusyId(member.id)
    setError(null)
    try {
      await setMemberStatus(member.id, member.status === 'active' ? 'disabled' : 'active')
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '操作失败')
    } finally {
      setBusyId(null)
    }
  }

  const changeMyPassword = async (event: FormEvent) => {
    event.preventDefault()
    setFormError(null)
    if (myPassword.length < 12) {
      setFormError('密码至少 12 位')
      return
    }
    if (myPassword !== myConfirm) {
      setFormError('两次密码不一致')
      return
    }
    try {
      await saveMyPassword(myUsername.trim(), myPassword)
      setPasswordOpen(false)
      setMyPassword('')
      setMyConfirm('')
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : '保存失败')
    }
  }

  const copyPassword = async () => {
    if (!created) return
    try {
      await navigator.clipboard.writeText(created.password)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  if (!isOwner) {
    return (
      <div className="members-page">
        <section className="panel">
          <div className="panel__head"><h2>成员</h2></div>
          <p className="muted">只有主控可以管理成员。</p>
        </section>
      </div>
    )
  }

  return (
    <div className="members-page">
      <section className="page-intro">
        <p className="page-intro__text">成员账号由主控创建。连续输错 5 次锁定 30 分钟；24 小时内锁 3 次，需要主控解锁。</p>
        <div className="page-intro__actions">
          <button className="button button--ghost" type="button" onClick={() => { setFormError(null); setPasswordOpen(true); setMyUsername(members.find((item) => item.role === 'owner')?.username ?? '') }}>
            <Icon name="clock" />
            修改我的密码
          </button>
          <button className="button button--primary" type="button" onClick={() => { setFormError(null); setCreateOpen(true) }}>
            <Icon name="plus" />
            新建成员
          </button>
        </div>
      </section>

      {error && <p className="form-error">{error}</p>}

      {loading ? (
        <p className="muted">加载中…</p>
      ) : members.length === 0 ? (
        <section className="panel"><p className="muted">还没有成员。</p></section>
      ) : (
        <section className="member-list panel">
          <div className="member-row member-row--head">
            <span>成员</span><span>角色</span><span>状态</span><span>最后登录</span><span>操作</span>
          </div>
          {members.map((member) => {
            const lock = lockedLabel(member)
            const disabled = member.status === 'disabled'
            return (
              <div className="member-row" key={member.id}>
                <div className="member-cell">
                  <strong>{member.display_name || member.username || '未命名'}</strong>
                  <span className="muted">{member.username ? `@${member.username}` : '未设置账号'}</span>
                </div>
                <div className="member-cell">
                  <span className={`member-role${member.role === 'owner' ? ' member-role--owner' : ''}`}>
                    {member.role === 'owner' ? '主控' : '成员'}
                  </span>
                </div>
                <div className="member-cell">
                  <span className={`member-state${disabled ? ' member-state--off' : lock ? ' member-state--lock' : ''}`}>
                    {disabled ? '已停用' : lock ?? '正常'}
                  </span>
                  {member.credentials && member.credentials.failed_count > 0 && !lock && (
                    <span className="muted">错误 {member.credentials.failed_count} 次</span>
                  )}
                </div>
                <div className="member-cell">
                  <span>{member.credentials?.last_login_at ? timeAgo(member.credentials.last_login_at) : '—'}</span>
                </div>
                <div className="member-actions">
                  {lock && (
                    <button className="button button--small button--ghost" type="button" disabled={busyId === member.id} onClick={() => void unlock(member)}>
                      解锁
                    </button>
                  )}
                  <button className="button button--small button--ghost" type="button" disabled={busyId === member.id} onClick={() => void reset(member)}>
                    重置密码
                  </button>
                  <button className="button button--small button--ghost" type="button" disabled={busyId === member.id} onClick={() => void toggleStatus(member)}>
                    {disabled ? '启用' : '停用'}
                  </button>
                </div>
              </div>
            )
          })}
        </section>
      )}

      <Modal open={createOpen} title="新建成员" onClose={() => setCreateOpen(false)}>
        <form className="form" onSubmit={(event) => void create(event)}>
          <label className="field">
            <span>账号</span>
            <input value={createName} onChange={(event) => setCreateName(event.target.value)} placeholder="3–32 位小写字母、数字、下划线" required autoFocus />
          </label>
          <label className="field">
            <span>显示名</span>
            <input value={createDisplay} onChange={(event) => setCreateDisplay(event.target.value)} placeholder="例如：任务系统 Agent 负责人" />
          </label>
          <label className="field">
            <span>角色</span>
            <select value={createRole} onChange={(event) => setCreateRole(event.target.value as 'member' | 'owner')}>
              <option value="member">成员</option>
              <option value="owner">主控</option>
            </select>
          </label>
          {formError && <p className="form-error">{formError}</p>}
          <div className="modal__actions">
            <button className="button button--ghost" type="button" onClick={() => setCreateOpen(false)}>取消</button>
            <button className="button button--primary" type="submit">创建成员</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(created)} title="一次性密码" onClose={() => setCreated(null)}>
        {created && (
          <div className="form">
            <p className="muted">账号 <code>{created.username}</code> 的初始密码只显示这一次。交给本人后让他自己保存。</p>
            <div className="key-reveal">
              <code>{created.password}</code>
              <button className="button button--ghost button--small" type="button" onClick={() => void copyPassword()}>
                <Icon name={copied ? 'check' : 'copy'} />
                {copied ? '已复制' : '复制'}
              </button>
            </div>
            <div className="modal__actions">
              <button className="button button--primary" type="button" onClick={() => setCreated(null)}>我已保存</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={passwordOpen} title="修改我的密码" onClose={() => setPasswordOpen(false)}>
        <form className="form" onSubmit={(event) => void changeMyPassword(event)}>
          <label className="field">
            <span>账号</span>
            <input value={myUsername} onChange={(event) => setMyUsername(event.target.value)} required />
          </label>
          <label className="field">
            <span>新密码（至少 12 位）</span>
            <input type="password" value={myPassword} onChange={(event) => setMyPassword(event.target.value)} required />
          </label>
          <label className="field">
            <span>确认新密码</span>
            <input type="password" value={myConfirm} onChange={(event) => setMyConfirm(event.target.value)} required />
          </label>
          {formError && <p className="form-error">{formError}</p>}
          <div className="modal__actions">
            <button className="button button--ghost" type="button" onClick={() => setPasswordOpen(false)}>取消</button>
            <button className="button button--primary" type="submit">保存</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
