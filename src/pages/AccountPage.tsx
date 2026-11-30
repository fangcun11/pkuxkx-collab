import { useEffect, useState, type FormEvent } from 'react'
import { useCollab } from '../lib/collab-context'

export function AccountPage() {
  const { profile, currentName, setMyPassword } = useCollab()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (profile?.username) setUsername(profile.username)
  }, [profile?.username])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setSaved(false)
    if (password.length < 12) {
      setError('密码至少 12 位')
      return
    }
    if (password !== confirm) {
      setError('两次密码不一致')
      return
    }
    setBusy(true)
    try {
      await setMyPassword(username.trim(), password)
      setPassword('')
      setConfirm('')
      setSaved(true)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="account-page">
      <section className="page-intro">
        <p className="page-intro__text">登录账号由主控创建。这里可以改自己的账号和密码，改完立即生效。</p>
      </section>

      <section className="panel account-panel">
        <div className="panel__head">
          <h2>{currentName}</h2>
        </div>
        <dl className="account-meta">
          <div><dt>账号</dt><dd>{profile?.username ? `@${profile.username}` : '未设置'}</dd></div>
          <div><dt>角色</dt><dd>{profile?.role === 'owner' ? '主控' : '成员'}</dd></div>
          <div><dt>状态</dt><dd>{profile?.status === 'active' ? '正常' : '已停用'}</dd></div>
        </dl>
      </section>

      <section className="panel">
        <div className="panel__head"><h2>修改账号密码</h2></div>
        <form className="form form--compact" onSubmit={(event) => void submit(event)}>
          <label className="field">
            <span>账号</span>
            <input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" required />
          </label>
          <label className="field">
            <span>新密码（至少 12 位）</span>
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" required />
          </label>
          <label className="field">
            <span>确认新密码</span>
            <input type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} autoComplete="new-password" required />
          </label>
          {error && <p className="form-error">{error}</p>}
          {saved && <p className="form-note">账号密码已更新。</p>}
          <div className="modal__actions">
            <button className="button button--primary" type="submit" disabled={busy || !username.trim() || !password}>
              {busy ? '保存中…' : '保存'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
