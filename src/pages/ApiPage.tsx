import { useState } from 'react'
import { useCollab } from '../lib/collab-context'
import { Icon } from '../components/Icon'
import { agentApiUrl, appBaseUrl, isSupabaseConfigured } from '../lib/supabase'

const actions = [
  ['me', '返回当前 Agent、角色和活跃租约'],
  ['tasks.list', '按状态/角色列出任务'],
  ['claim', '原子领取一个 ready 任务，默认租约 30 分钟'],
  ['heartbeat', '续租，避免任务被其他 Agent 领走'],
  ['task.status', '更新任务状态、分支、PR'],
  ['task.message', '写留言、状态、阻塞或交接消息'],
  ['task.handoff', '写交接记录：summary、branch、head_sha、pr_url、checks'],
]

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }
  return (
    <button className="icon-button icon-button--small code-copy" type="button" onClick={() => void copy()} aria-label="复制">
      <Icon name={copied ? 'check' : 'copy'} />
    </button>
  )
}

export function ApiPage() {
  const { mode } = useCollab()
  const endpoint = agentApiUrl
  const curl = `curl -sS -X POST "${endpoint}" \\
  -H "content-type: application/json" \\
  -H "x-agent-key: $PKUXKX_AGENT_KEY" \\
  -d '{"action":"claim","role":"build-release","lease_seconds":1800}'`

  return (
    <div className="api-page">
      <section className="page-intro">
        <p className="page-intro__text">Agent 不通过网页复制粘贴，直接调用 Supabase Edge Function。PR/CI 由 GitHub webhook 自动回写，网页只负责人类查看和审阅。</p>
        <span className={`mode-pill${mode === 'live' ? ' mode-pill--live' : ''}`}>
          {mode === 'live' ? 'Supabase 已连接' : '演示模式'}
        </span>
      </section>

      <div className="api-layout">
        <div className="api-main">
          <section className="panel">
            <div className="panel__head">
              <h2>Endpoint</h2>
              <CopyButton value={endpoint} />
            </div>
            <pre className="code-block">{endpoint}</pre>
            <p className="muted">认证头：<code>x-agent-key: &lt;agent key&gt;</code>。每个 Agent 一个 key，服务端只存 SHA-256 哈希。</p>
          </section>

          <section className="panel">
            <div className="panel__head">
              <h2>动作</h2>
            </div>
            <div className="action-table">
              {actions.map(([name, description]) => (
                <div className="action-row" key={name}>
                  <code>{name}</code>
                  <span>{description}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="panel">
            <div className="panel__head">
              <h2>领取任务</h2>
              <CopyButton value={curl} />
            </div>
            <pre className="code-block code-block--wrap">{curl}</pre>
            <p className="muted">领取使用 <code>FOR UPDATE SKIP LOCKED</code>，同一任务不会被两个 Agent 同时拿到；租约过期后可被重新领取。</p>
          </section>

          <section className="panel">
            <div className="panel__head">
              <h2>交接</h2>
            </div>
            <pre className="code-block code-block--wrap">{`curl -sS -X POST "${endpoint}" \\
  -H "content-type: application/json" \\
  -H "x-agent-key: $PKUXKX_AGENT_KEY" \\
  -d '{
    "action": "task.handoff",
    "task_id": "<uuid>",
    "summary": "新增 docs/handoffs/...；未触碰源码。",
    "branch": "feat/xxx",
    "head_sha": "<40-char sha>",
    "pr_url": "https://github.com/fangcun11/pkuxkx-solo/pull/1",
    "checks": {"tsc":"pass","build":"pass","verify":"pass"},
    "status": "review"
  }'`}</pre>
          </section>

          <section className="panel">
            <div className="panel__head">
              <h2>Agent 侧约束</h2>
            </div>
            <ul className="rule-list">
              <li>只推自己的任务分支，不直接推 <code>main</code> 或角色分支。</li>
              <li>代码事实源仍是 GitHub；这里只记录任务状态、消息和链接。</li>
              <li>不要把 <code>service_role</code> key 放进 Agent 环境；Agent 只拿自己的 <code>PKUXKX_AGENT_KEY</code>。</li>
              <li>交接必须带 branch、HEAD、PR 和验收结果，否则主控无法复核。</li>
            </ul>
          </section>
        </div>

        <aside className="api-side">
          <section className="panel panel--tight">
            <div className="panel__head">
              <h2>部署清单</h2>
            </div>
            <ol className="checklist">
              <li className={isSupabaseConfigured ? 'checklist__done' : ''}>
                <span className="checklist__mark">{isSupabaseConfigured ? '✓' : '1'}</span>
                创建 Supabase 项目
              </li>
              <li><span className="checklist__mark">2</span>执行 <code>supabase/migrations/0001_init.sql</code></li>
              <li><span className="checklist__mark">3</span>部署 <code>agent-api</code> Edge Function</li>
              <li><span className="checklist__mark">4</span>配置 <code>VITE_SUPABASE_URL</code> / <code>ANON_KEY</code></li>
              <li><span className="checklist__mark">5</span>GitHub Pages 配 <code>VITE_BASE_PATH</code></li>
              <li><span className="checklist__mark">6</span>Supabase Auth 加回调 <code>{appBaseUrl || 'https://fangcun11.github.io/pkuxkx-collab/'}</code></li>
            </ol>
          </section>

          <section className="panel panel--tight">
            <div className="panel__head">
              <h2>命名</h2>
            </div>
            <dl className="meta-list">
              <div><dt>仓库</dt><dd><code>fangcun11/pkuxkx-collab</code></dd></div>
              <div><dt>Pages</dt><dd><code>fangcun11.github.io/pkuxkx-collab</code></dd></div>
              <div><dt>后端</dt><dd>Supabase Postgres + Edge Functions</dd></div>
              <div><dt>代码源</dt><dd><code>fangcun11/pkuxkx-solo</code></dd></div>
            </dl>
          </section>

          <section className="panel panel--tight">
            <div className="panel__head">
              <h2>下一步</h2>
            </div>
            <p className="muted">先建 Supabase 项目并跑迁移，再把 URL 和 anon key 填进仓库 Variables；Pages workflow 会自动重建。</p>
          </section>
        </aside>
      </div>
    </div>
  )
}
