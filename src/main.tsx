import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import { CollabProvider } from './lib/collab-context'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <CollabProvider>
        <App />
      </CollabProvider>
    </HashRouter>
  </StrictMode>,
)
