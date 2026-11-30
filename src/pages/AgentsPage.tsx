import { Link } from 'react-router-dom'
import { useCollab } from '../lib/collab-context'
import { EmptyState } from '../components/EmptyState'
import { Icon } from '../components/Icon'
import { RoleBadge } from '../components/Badges'
import { formatDateTime, timeAgo } from '../lib/format'
import { agentApiUrl } from '../lib/supabase'

const kindLabels = {
  human: '人类',
  external: '外部 Agent',
  internal: '内部 Agent',
}

export function AgentsPage() {
  const { snapshot, mode } = useCollab()

  return (
    <div className="agents-page">
      <section className="page-intro">
        <p className="page-intro__text">每个 Agent 一个独立 key，按角色领取任务，操作会写进事件记录。</p>
        <Link className="button button--primary" to="/api">
          <Icon name="code" />
          接入说明
        </Link>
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
        <EmptyState title="还没有 Agent" hint="在 Supabase 里创建第一个 Agent 和 API key。" />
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
              <p>在 Supabase SQL Editor 执行迁移里的 <code>create_agent</code> 示例，拿到一次性明文 key；数据库只存 SHA-256 哈希。</p>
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
    </div>
  )
}
