import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { Session } from '@supabase/supabase-js'
import {
  addMessage as addMessageRecord,
  createTask as createTaskRecord,
  displayName,
  getSession,
  loadSnapshot,
  mode,
  onAuthChange,
  resetDemo,
  signInWithEmail,
  signInWithGitHub,
  signOut,
  subscribeToChanges,
  updateTask as updateTaskRecord,
} from './data'
import type {
  MessageKind,
  NewTaskInput,
  Snapshot,
  Task,
  TaskPatch,
} from './types'

const emptySnapshot: Snapshot = {
  tasks: [],
  agents: [],
  messages: [],
  handoffs: [],
  events: [],
}

interface CollabContextValue {
  mode: 'demo' | 'live'
  loading: boolean
  busy: boolean
  error: string | null
  notice: string | null
  snapshot: Snapshot
  session: Session | null
  currentName: string
  refresh: () => Promise<void>
  createTask: (input: NewTaskInput) => Promise<Task>
  updateTask: (id: string, patch: TaskPatch) => Promise<Task>
  addMessage: (taskId: string, body: string, kind: MessageKind) => Promise<void>
  resetDemoData: () => Promise<void>
  loginGitHub: () => Promise<void>
  loginEmail: (email: string) => Promise<void>
  logout: () => Promise<void>
  clearError: () => void
}

const CollabContext = createContext<CollabContextValue | null>(null)

export function CollabProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<Snapshot>(emptySnapshot)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const mounted = useRef(true)

  const refresh = useCallback(async () => {
    const next = await loadSnapshot()
    if (mounted.current) setSnapshot(next)
  }, [])

  useEffect(() => {
    mounted.current = true
    let unsubscribeAuth = () => {}
    let unsubscribeData = () => {}

    const boot = async () => {
      try {
        const current = mode === 'demo' ? null : await getSession()
        if (!mounted.current) return
        setSession(current)
        if (mode === 'demo' || current) {
          await refresh()
        }
      } catch (cause) {
        if (mounted.current) setError(cause instanceof Error ? cause.message : '加载失败')
      } finally {
        if (mounted.current) setLoading(false)
      }
    }

    void boot()

    if (mode === 'live') {
      unsubscribeAuth = onAuthChange((nextSession) => {
        setSession(nextSession)
        if (nextSession) {
          void refresh().catch((cause: unknown) => {
            setError(cause instanceof Error ? cause.message : '加载失败')
          })
        } else {
          setSnapshot(emptySnapshot)
        }
      })
    }

    return () => {
      mounted.current = false
      unsubscribeAuth()
      unsubscribeData()
    }
  }, [refresh])

  useEffect(() => {
    if (mode !== 'live' || !session) return
    const unsubscribe = subscribeToChanges(() => {
      void refresh().catch(() => {})
    })
    return unsubscribe
  }, [session, refresh])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 2600)
    return () => window.clearTimeout(timer)
  }, [notice])

  const run = useCallback(async <T,>(work: () => Promise<T>, success?: string): Promise<T> => {
    setBusy(true)
    setError(null)
    try {
      const result = await work()
      await refresh()
      if (success) setNotice(success)
      return result
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '操作失败'
      setError(message)
      throw cause
    } finally {
      setBusy(false)
    }
  }, [refresh])

  const value = useMemo<CollabContextValue>(() => ({
    mode,
    loading,
    busy,
    error,
    notice,
    snapshot,
    session,
    currentName: displayName(session),
    refresh,
    createTask: (input) => run(() => createTaskRecord(input, session), '任务已创建'),
    updateTask: (id, patch) => run(() => updateTaskRecord(id, patch, session), '任务已更新'),
    addMessage: async (taskId, body, kind) => {
      await run(() => addMessageRecord(taskId, body, kind, session), '留言已发送')
    },
    resetDemoData: async () => {
      await run(async () => {
        const next = await resetDemo()
        setSnapshot(next)
      }, '演示数据已重置')
    },
    loginGitHub: async () => {
      try {
        await signInWithGitHub()
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : '登录失败')
      }
    },
    loginEmail: async (email) => {
      try {
        await signInWithEmail(email)
        setNotice('登录链接已发送，请查收邮箱')
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : '登录失败')
      }
    },
    logout: async () => {
      try {
        await signOut()
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : '退出失败')
      }
    },
    clearError: () => setError(null),
  }), [busy, error, loading, notice, refresh, run, session, snapshot])

  return <CollabContext.Provider value={value}>{children}</CollabContext.Provider>
}

export function useCollab(): CollabContextValue {
  const value = useContext(CollabContext)
  if (!value) throw new Error('useCollab must be used inside CollabProvider')
  return value
}
