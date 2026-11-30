import { NavLink, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { Icon } from './Icon'
import { useCollab } from '../lib/collab-context'
import { isSupabaseConfigured } from '../lib/supabase'

function pageTitle(pathname: string): { eyebrow: string; title: string } {
  if (pathname.startsWith('/task/')) return { eyebrow: '任务详情', title: '任务' }
  if (pathname === '/agents') return { eyebrow: '协作成员', title: 'Agent' }
  if (pathname === '/members') return { eyebrow: '账号与权限', title: '成员' }
  if (pathname === '/account') return { eyebrow: '账号与权限', title: '账号' }
  if (pathname === '/api') return { eyebrow: '接入说明', title: '接口' }
  return { eyebrow: '多 Agent 协作', title: '任务板' }
}

const baseNavItems = [
  { to: '/', label: '任务板', icon: 'board' as const },
  { to: '/agents', label: 'Agent', icon: 'bot' as const },
  { to: '/api', label: '接口', icon: 'code' as const },
  { to: '/account', label: '账号', icon: 'users' as const },
]

export function Shell({ children }: { children: ReactNode }) {
  const location = useLocation()
  const { mode, currentName, logout, error, clearError, notice, resetDemoData, busy, isOwner } = useCollab()
  const heading = pageTitle(location.pathname)
  const navItems = isOwner
    ? [...baseNavItems, { to: '/members', label: '成员', icon: 'users' as const }]
    : baseNavItems

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar__brand">
          <div className="brand-mark">客</div>
          <div>
            <div className="sidebar__brand-name">PKUXKX</div>
            <div className="sidebar__brand-sub">协作台</div>
          </div>
        </div>

        <nav className="sidebar__nav" aria-label="主导航">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) => `nav-item${isActive ? ' nav-item--active' : ''}`}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar__footer">
          <div className="sidebar__mode">
            <span className={`mode-dot${mode === 'live' ? ' mode-dot--live' : ''}`} />
            {mode === 'live' ? 'Supabase 已连接' : '本地演示模式'}
          </div>
          <a
            className="sidebar__link"
            href="https://github.com/fangcun11/pkuxkx-collab"
            target="_blank"
            rel="noreferrer"
          >
            <Icon name="git" />
            仓库
          </a>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar__heading">
            <span className="topbar__eyebrow">{heading.eyebrow}</span>
            <h1>{heading.title}</h1>
          </div>
          <div className="topbar__actions">
            {mode === 'demo' && (
              <button className="button button--ghost button--small" type="button" onClick={() => void resetDemoData()} disabled={busy}>
                <Icon name="refresh" />
                重置演示数据
              </button>
            )}
            <span className="topbar__user">{currentName}</span>
            {isSupabaseConfigured && (
              <button className="icon-button" type="button" aria-label="退出登录" onClick={() => void logout()}>
                <Icon name="logout" />
              </button>
            )}
          </div>
        </header>

        {mode === 'demo' && (
          <div className="setup-banner">
            <div>
              <strong>当前是演示模式。</strong>
              <span>数据只写入本机 localStorage；配置 Supabase 后切换为真实多人协作。</span>
            </div>
            <NavLink to="/api" className="button button--small button--ghost">查看接入</NavLink>
          </div>
        )}

        <main className="page">{children}</main>
      </div>

      {error && (
        <div className="toast toast--error" role="alert">
          <Icon name="alert" />
          <span>{error}</span>
          <button className="icon-button icon-button--small" type="button" onClick={clearError} aria-label="关闭">
            <Icon name="close" />
          </button>
        </div>
      )}
      {notice && (
        <div className="toast toast--ok" role="status">
          <Icon name="check" />
          <span>{notice}</span>
        </div>
      )}
    </div>
  )
}
