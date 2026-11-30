import { useState, type FormEvent } from 'react'
import { useCollab } from '../lib/collab-context'

export function LoginPage() {
  const { loginMember, bootstrapOwner, error, notice } = useCollab()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const showBootstrap = /(?:[?&])bootstrap=1/.test(`${window.location.search}${window.location.hash}`)
  const [setupOpen, setSetupOpen] = useState(showBootstrap)
  const [setupName, setSetupName] = useState('')
  const [setupDisplay, setSetupDisplay] = useState('')
  const [setupPassword, setSetupPassword] = useState('')
  const [setupConfirm, setSetupConfirm] = useState('')
  const [setupBusy, setSetupBusy] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!username.trim() || !password) return
    setBusy(true)
    setLocalError(null)
    try {
      await loginMember(username.trim(), password)
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : '登录失败')
    } finally {
      setBusy(false)
    }
  }

  const setup = async (event: FormEvent) => {
    event.preventDefault()
    setLocalError(null)
    if (setupPassword.length < 12) {
      setLocalError('密码至少 12 位')
      return
    }
    if (setupPassword !== setupConfirm) {
      setLocalError('两次密码不一致')
      return
    }
    setSetupBusy(true)
    try {
      await bootstrapOwner(setupName.trim(), setupPassword, setupDisplay.trim() || setupName.trim())
      setUsername(setupName.trim())
      setPassword(setupPassword)
      setSetupOpen(false)
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : '初始化失败')
    } finally {
      setSetupBusy(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-brand">
          <div className="brand-mark">客</div>
          <div>
            <div className="login-brand__name">PKUXKX</div>
            <div className="login-brand__sub">协作台</div>
          </div>
        </div>
        <h1>登录协作台</h1>
        <p className="login-copy">账号由主控创建。登录后才能读写任务和消息。</p>

        <form className="form form--compact" onSubmit={(event) => void submit(event)}>
          <label className="field">
            <span>账号</span>
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="例如 fangcun11"
              autoComplete="username"
              required
            />
          </label>
          <label className="field">
            <span>密码</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          <button className="button button--primary button--full" type="submit" disabled={busy || !username.trim() || !password}>
            {busy ? '登录中…' : '登录'}
          </button>
        </form>

        {(localError || error) && <p className="login-error">{localError || error}</p>}
        {notice && <p className="login-note">{notice}</p>}

        <p className="login-foot">连续输错 5 次会锁定 30 分钟；24 小时内锁 3 次，需要主控解锁。</p>

        {showBootstrap && (!setupOpen ? (
          <button className="login-setup-link" type="button" onClick={() => setSetupOpen(true)}>
            首次部署？初始化主控
          </button>
        ) : (
          <form className="form form--compact login-setup" onSubmit={(event) => void setup(event)}>
            <p className="muted">只在还没有主控时可用。创建后这个入口会自动关闭。</p>
            <label className="field">
              <span>主控账号</span>
              <input value={setupName} onChange={(event) => setSetupName(event.target.value)} placeholder="例如 fangcun11" required />
            </label>
            <label className="field">
              <span>显示名</span>
              <input value={setupDisplay} onChange={(event) => setSetupDisplay(event.target.value)} placeholder="主控" />
            </label>
            <label className="field">
              <span>密码（至少 12 位）</span>
              <input type="password" value={setupPassword} onChange={(event) => setSetupPassword(event.target.value)} required />
            </label>
            <label className="field">
              <span>确认密码</span>
              <input type="password" value={setupConfirm} onChange={(event) => setSetupConfirm(event.target.value)} required />
            </label>
            <div className="modal__actions">
              <button className="button button--ghost" type="button" onClick={() => setSetupOpen(false)}>取消</button>
              <button className="button button--primary" type="submit" disabled={setupBusy || !setupName.trim()}>
                {setupBusy ? '创建中…' : '创建主控'}
              </button>
            </div>
          </form>
        ))}
      </div>
    </div>
  )
}
