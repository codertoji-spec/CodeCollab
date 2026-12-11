import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

const STAGES = [
  'Connecting to room…',
  'Syncing Yjs workspace…',
  'Establishing PQ-E2E tunnel…',
  'Preparing editor…',
]

export default function WorkspaceLoader({ message }) {
  const [stageIndex, setStageIndex] = useState(0)

  useEffect(() => {
    if (message) return undefined
    const timer = setInterval(() => {
      setStageIndex((prev) => (prev + 1) % STAGES.length)
    }, 1600)
    return () => clearInterval(timer)
  }, [message])

  const statusText = message || STAGES[stageIndex]

  return (
    <div
      role="status"
      aria-live="polite"
      className="h-screen w-full bg-[#0b0b12] flex flex-col items-center justify-center p-6 text-slate-100"
    >
      <style>{`
        @keyframes ccRingSpin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        .cc-ring {
          transform-box: view-box;
          transform-origin: 60px 60px;
          animation: ccRingSpin 3s cubic-bezier(0.65, 0, 0.35, 1) infinite;
        }
        .cc-ring-rev {
          transform-box: view-box;
          transform-origin: 60px 60px;
          animation: ccRingSpin 2.4s cubic-bezier(0.65, 0, 0.35, 1) infinite reverse;
        }
        @media (prefers-reduced-motion: reduce) {
          .cc-ring, .cc-ring-rev {
            animation: none;
          }
        }
      `}</style>

      <svg viewBox="0 0 120 120" className="w-28 h-28 mb-4" fill="none" aria-hidden="true">
        <circle
          cx="60"
          cy="60"
          r="50"
          stroke="#facc15"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="180 140"
          className="cc-ring"
        />
        <circle
          cx="60"
          cy="60"
          r="39"
          stroke="#10b981"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="140 110"
          className="cc-ring-rev"
        />
        <circle
          cx="60"
          cy="60"
          r="28"
          stroke="#38bdf8"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="95 90"
          className="cc-ring"
          style={{ animationDuration: '1.9s' }}
        />
        <circle
          cx="60"
          cy="60"
          r="16"
          stroke="#e2e8f0"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="50 60"
          className="cc-ring-rev"
          style={{ animationDuration: '1.5s' }}
        />
      </svg>

      <div className="text-sm font-semibold text-slate-100">Loading workspace</div>
      <div className="text-xs font-mono text-slate-400 mt-1 mb-4">{statusText}</div>

      <Link
        to="/dashboard"
        className="text-xs text-slate-500 hover:text-slate-200 transition-colors"
      >
        ← Back to Dashboard
      </Link>
    </div>
  )
}
