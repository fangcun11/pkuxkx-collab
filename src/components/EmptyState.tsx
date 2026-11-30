import type { ReactNode } from 'react'
import { Icon } from './Icon'

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <div className="empty-state__mark">
        <Icon name="board" />
      </div>
      <h3>{title}</h3>
      {hint && <p>{hint}</p>}
      {action}
    </div>
  )
}

export function LoadingScreen() {
  return (
    <div className="loading-screen">
      <div className="brand-mark">客</div>
      <div className="loading-screen__text">正在加载协作台</div>
      <div className="loading-screen__bar"><span /></div>
    </div>
  )
}
