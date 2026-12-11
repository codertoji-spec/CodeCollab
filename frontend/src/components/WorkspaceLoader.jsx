import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

const STAGES = [
  'Connecting to room…',
  'Syncing Yjs workspace…',
  'Establishing PQ-E2E tunnel…',
  'Preparing editor…',
]

const RINGS = [
  { r: 50, stroke: '#facc15', width: 2.5, dash: '180 140', duration: 3, reverse: false },
  { r: 39, stroke: '#10b981', width: 2.5, dash: '140 110', duration: 2.4, reverse: true },
  { r: 28, stroke: '#38bdf8', width: 2.5, dash: '95 90', duration: 1.9, reverse: false },
  { r: 16, stroke: '#e2e8f0', width: 2, dash: '50 60', duration: 1.5, reverse: true },
]

export default function WorkspaceLoader({ message }) {
  const reducedMotion = useReducedMotion()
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
      className="h-screen w-full bg-dark-900 flex flex-col items-center justify-center px-4"
    >
      <motion.div
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col items-center text-center"
      >
        {/* Concentric SVG Rings */}
        <svg viewBox="0 0 120 120" className="w-28 h-28 mb-5" fill="none" aria-hidden="true">
          {RINGS.map((ring) => (
            <motion.circle
              key={ring.r}
              cx="60"
              cy="60"
              r={ring.r}
              stroke={ring.stroke}
              strokeWidth={ring.width}
              strokeLinecap="round"
              strokeDasharray={ring.dash}
              style={{ transformOrigin: '60px 60px' }}
              animate={
                reducedMotion
                  ? { opacity: [0.45, 0.95, 0.45] }
                  : { rotate: ring.reverse ? -360 : 360 }
              }
              transition={
                reducedMotion
                  ? { duration: 1.8, repeat: Infinity, ease: 'easeInOut' }
                  : { duration: ring.duration, repeat: Infinity, ease: [0.65, 0, 0.35, 1] }
              }
            />
          ))}
        </svg>

        <h2 className="text-base font-semibold text-slate-100 tracking-tight mb-1">
          Loading workspace
        </h2>

        <div className="h-5 flex items-center justify-center overflow-hidden mb-4">
          <AnimatePresence mode="wait">
            <motion.p
              key={statusText}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="text-xs font-mono text-slate-400"
            >
              {statusText}
            </motion.p>
          </AnimatePresence>
        </div>

        <Link
          to="/dashboard"
          className="text-xs text-slate-500 hover:text-slate-200 transition-colors"
        >
          ← Back to Dashboard
        </Link>
      </motion.div>
    </div>
  )
}
