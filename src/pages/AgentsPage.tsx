import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useCollab } from '../lib/collab-context'
import { EmptyState } from '../components/EmptyState'
import { Icon } from '../components/Icon'
import { Modal } from '../components/Modal'
import { RoleBadge } from '../components/Badges'
import { formatDateTime, timeAgo } from '../lib/format'
import { agentApiUrl } from '../lib/supabase'
import { ROLES, ROLE_LABELS, type AgentKind, type Role } from '../lib/types'

const kindLabels = {
  human: '人类',
  external: '外部 Agent',
  internal: '内部 Agent',
}

export function AgentsPage() {
  const { snapshot, mode, createAgent, busy } = useCollab()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [role, setRole] = useState<Role>('build-release')
  const [kind, setKind] = useState<AgentKind>('external')
  const [apiKey, setApiKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const close = () => {
    setOpen(false)
    setApiKey(null)
    setError(null)
    setCopied(false)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim()) {
      setError('给 Agent 起一个名字')
      return
    }
    setError(null)
    try {
      const result = await createAgent(name.trim(), role, kind)
      setApiKey(result.api_key)
      setName('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '创建失败')
    }
  }

  const copyKey = async () => {
    if (!apiKey) return
    try {
      await navigator.clipboard.writeText(apiKey)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="agents-page">
      <section className="page-intro">
        <p className="page-intro__text">每个 Agent 一个独立 key，按角色领取任务，操作会写进事件记录。</p>
        <div className="page-intro__actions">
          <button className="button button--primary" type="button" onClick={() => setOpen(true)}>
            <Icon name="plus" />
            新建 Agent
          </button>
          <Link className="button button--ghost" to="/api">
            <Icon name="code" />
            接入说明
          </Link>
        </div>
      </section>

      <section className="agent-grid">
        {snapshot.agents.map((agent) => (
          <article className="agent-card" key={agent.id}>
            <div className="agent-card__head">
              <div className="agent-avatar">{agent.name.slice(0, 1)}</div>
              <div className="agent-card__title">
                <h2>{agent.name}</h2>
                <span className={`agent-status agent-status--${agent.status}`}>
                  {agent.status === 'active' ? '在线' : agent.status === 'paused' ? '暂停' : '退役'}
                </span>
              </div>
            </div>
            <div className="agent-card__role">
              <RoleBadge role={agent.role} />
              <span className="agent-kind">{kindLabels[agent.kind]}</span>
            </div>
            <dl className="agent-card__meta">
              <div><dt>Key 前缀</dt><dd><code>{agent.api_key_prefix || '—'}</code></dd></div>
              <div><dt>最后活跃</dt><dd>{agent.last_seen_at ? timeAgo(agent.last_seen_at) : '—'}</dd></div>
              <div><dt>加入时间</dt><dd>{formatDateTime(agent.created_at)}</dd></div>
            </dl>
          </article>
        ))}
      </section>

      {snapshot.agents.length === 0 && (
        <EmptyState title="还没有 Agent" hint="点右上角新建一个 Agent，把一次性 key 交给它。" />
      )}

      <section className="panel agent-setup">
        <div className="panel__head">
          <h2>接入一个新 Agent</h2>
          <span className="panel__count">{mode === 'demo' ? '演示' : '生产'}</span>
        </div>
        <ol className="setup-steps">
          <li>
            <span className="setup-steps__num">1</span>
            <div>
              <strong>创建 Agent 记录</strong>
              <p>点右上角「新建 Agent」，填名字和角色；明文 key 只显示一次，数据库只存 SHA-256 哈希。</p>
            </div>
          </li>
          <li>
            <span className="setup-steps__num">2</span>
            <div>
              <strong>把 key 放到 Agent 环境变量</strong>
              <p><code>PKUXKX_AGENT_KEY</code> 只存在于外部 Agent 的运行时，不写进仓库、不写进前端。</p>
            </div>
          </li>
          <li>
            <span className="setup-steps__num">3</span>
            <div>
              <strong>调用 agent-api</strong>
              <p><code>{agentApiUrl}</code>，请求头带 <code>x-agent-key</code>。领取任务用 <code>claim</code>，完成后写 <code>handoff</code>。</p>
            </div>
          </li>
        </ol>
        <div className="agent-setup__footer">
          <span>GitHub 仍是代码事实源；这里只存协作状态、消息和链接。</span>
          <Link to="/api" className="text-link">查看 curl 示例</Link>
        </div>
      </section>

      <Modal open={open} title={apiKey ? 'Agent 已创建' : '新建 Agent'} onClose={close}>
        {apiKey ? (
          <div className="form">
            <p className="muted">这是该 Agent 唯一一次明文 key。关掉窗口后只能看到前缀，需要重发就新建一个。</p>
            <div className="key-reveal">
              <code>{apiKey}</code>
              <button className="button button--ghost button--small" type="button" onClick={() => void copyKey()}>
                <Icon name={copied ? 'check' : 'copy'} />
                {copied ? '已复制' : '复制'}
              </button>
            </div>
            <div className="modal__actions">
              <button className="button button--primary" type="button" onClick={close}>我已保存</button>
            </div>
          </div>
        ) : (
          <form className="form" onSubmit={(event) => void submit(event)}>
            <label className="field">
              <span>名称</span>
              <input value={name} onChange={(event) => setName(event.target.value)} placeholder="例如：Codex · 任务系统" autoFocus />
            </label>
            <div className="form__row">
              <label className="field">
                <span>角色</span>
                <select value={role} onChange={(event) => setRole(event.target.value as Role)}>
                  {ROLES.map((item) => <option key={item} value={item}>{ROLE_LABELS[item]}</option>)}
                </select>
              </label>
              <label className="field">
                <span>类型</span>
                <select value={kind} onChange={(event) => setKind(event.target.value as AgentKind)}>
                  <option value="external">外部 Agent</option>
                  <option value="internal">内部 Agent</option>
                </select>
              </label>
            </div>
            {error && <p className="form-error">{error}</p>}
            <div className="modal__actions">
              <button className="button button--ghost" type="button" onClick={close}>取消</button>
              <button className="button button--primary" type="submit" disabled={busy}>{busy ? '创建中…' : '创建 Agent'}</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  )
}
