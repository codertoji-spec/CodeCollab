import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FiArrowLeft, FiCode } from 'react-icons/fi'
import DeskArt from '../pages/DeskArt'
import '../pages/DesktopDashboard.css'
import './WorkspaceLoader.css'

const STAGES = [
  'Connecting to room…',
  'Syncing Yjs workspace…',
  'Establishing PQ-E2E tunnel…',
  'Preparing editor…',
]

export default function WorkspaceLoader({ message }) {
  const [stageIndex, setStageIndex] = useState(0)
  // Follow the theme chosen on the dashboard.
  const [light] = useState(() => typeof window !== 'undefined' && localStorage.getItem('cc_desk_theme') === 'light')

  useEffect(() => {
    if (message) return undefined
    const timer = setInterval(() => {
      setStageIndex((prev) => (prev + 1) % STAGES.length)
    }, 1600)
    return () => clearInterval(timer)
  }, [message])

  return (
    <div className="desk desk-loading" data-light={light}>
      {/* The server can't read the saved theme, so its HTML applies it before the app loads. */}
      {import.meta.env.SSR && <script dangerouslySetInnerHTML={{ __html:
        "document.currentScript.parentElement.dataset.light = localStorage.getItem('cc_desk_theme') === 'light'" }} />}
      <header><nav>
        <Link to="/" className="desk-brand"><FiCode />CodeCollab</Link>
      </nav></header>
      <main data-main-content tabIndex={-1}>
        <DeskArt />
        <div role="status" aria-live="polite">
          <h1>Loading <span>workspace</span></h1>
          <p>{message || STAGES[stageIndex]}</p>
        </div>
        <div className="desk-progress" aria-hidden="true" />
        <Link to="/dashboard" className="desk-back"><FiArrowLeft />Back to Dashboard</Link>
      </main>
    </div>
  )
}
