import { Navigate, Route, Routes } from 'react-router-dom'
import { useCollab } from './lib/collab-context'
import { Shell } from './components/Shell'
import { LoadingScreen } from './components/EmptyState'
import { BoardPage } from './pages/BoardPage'
import { TaskPage } from './pages/TaskPage'
import { AgentsPage } from './pages/AgentsPage'
import { ApiPage } from './pages/ApiPage'
import { LoginPage } from './pages/LoginPage'

export default function App() {
  const { loading, mode, session } = useCollab()

  if (loading) return <LoadingScreen />
  if (mode === 'live' && !session) return <LoginPage />

  return (
    <Shell>
      <Routes>
        <Route path="/" element={<BoardPage />} />
        <Route path="/task/:taskId" element={<TaskPage />} />
        <Route path="/agents" element={<AgentsPage />} />
        <Route path="/api" element={<ApiPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  )
}
