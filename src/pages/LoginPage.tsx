import { useState, type FormEvent } from 'react'
import { useCollab } from '../lib/collab-context'
import { Icon } from '../components/Icon'

export function LoginPage() {
  const { loginGitHub, loginEmail, error } = useCollab()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!email.trim()) return
    setBusy(true)
    try {
      await loginEmail(email.trim())
      setSent(true)
    } finally {
      setBusy(false)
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
        <p className="login-copy">用 GitHub 账号进入，或收一封邮箱登录链接。登录后才能读写任务和消息。</p>

        <button className="button button--primary button--full" type="button" onClick={() => void loginGitHub()}>
          <Icon name="git" />
          使用 GitHub 登录
        </button>

        <div className="login-divider"><span>或</span></div>

        <form className="form form--compact" onSubmit={submit}>
          <label className="field">
            <span>邮箱</span>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              required
            />
          </label>
          <button className="button button--ghost button--full" type="submit" disabled={busy || !email.trim()}>
            {busy ? '发送中…' : '发送登录链接'}
          </button>
        </form>

        {sent && <p className="login-note">链接已发送。打开邮件中的链接会回到当前 Pages 地址。</p>}
        {error && <p className="login-error">{error}</p>}

        <p className="login-foot">只允许被邀请的 GitHub 账号或邮箱登录；数据由 Supabase RLS 保护。</p>
      </div>
    </div>
  )
}
