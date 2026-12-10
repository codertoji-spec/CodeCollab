import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

const STAGES = [
  'Connecting to room…',
  'Syncing Yjs workspace…',
  'Establishing PQ-E2E tunnel…',
  'Preparing editor…',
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
      className="h-screen w-full bg-dark-900 flex items-center justify-center px-4 relative overflow-hidden"
    >
      {/* Subtle ambient glow (opacity-only, Tier 3 safe) */}
      <motion.div
        aria-hidden="true"
        className="absolute w-80 h-80 rounded-full bg-yellow-400/10 blur-3xl pointer-events-none"
        animate={reducedMotion ? { opacity: 0.35 } : { opacity: [0.25, 0.5, 0.25], scale: [0.95, 1.05, 0.95] }}
        transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
      />

      <motion.div
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-sm rounded-2xl border border-white/10 bg-dark-800/85 backdrop-blur-md px-8 py-7 shadow-2xl flex flex-col items-center text-center"
      >
        {/* Animated SVG code mark + orbital ring */}
        <div className="relative w-16 h-16 flex items-center justify-center mb-5">
          {!reducedMotion && (
            <motion.svg
              viewBox="0 0 64 64"
              className="absolute inset-0 w-full h-full"
              animate={{ rotate: 360 }}
              transition={{ duration: 2.2, repeat: Infinity, ease: 'linear' }}
            >
              <defs>
                <linearGradient id="cc-loader-arc" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#facc15" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.15" />
                </linearGradient>
              </defs>
              <circle
                cx="32"
                cy="32"
                r="29"
                fill="none"
                stroke="url(#cc-loader-arc)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray="115 70"
              />
            </motion.svg>
          )}

          <svg viewBox="0 0 36 36" className="w-8 h-8" fill="none">
            {/* Left bracket < */}
            <motion.path
              d="M13 11L6 18L13 25"
              stroke="#facc15"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={reducedMotion ? { pathLength: 1 } : { pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            />
            {/* Slash / */}
            <motion.path
              d="M20.5 9.5L15.5 26.5"
              stroke="#10b981"
              strokeWidth="2.5"
              strokeLinecap="round"
              initial={reducedMotion ? { pathLength: 1 } : { pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.4, delay: reducedMotion ? 0 : 0.14, ease: [0.16, 1, 0.3, 1] }}
            />
            {/* Right bracket > */}
            <motion.path
              d="M23 11L30 18L23 25"
              stroke="#facc15"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={reducedMotion ? { pathLength: 1 } : { pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.45, delay: reducedMotion ? 0 : 0.26, ease: [0.16, 1, 0.3, 1] }}
            />
          </svg>
        </div>

        <h2 className="text-sm font-semibold text-slate-100 tracking-tight mb-1.5">
          Loading workspace
        </h2>

        {/* Smooth cross-fade status text */}
        <div className="h-5 flex items-center justify-center overflow-hidden mb-5">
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

        {/* GPU-composited indeterminate progress bar */}
        <div className="w-full h-1 rounded-full bg-white/5 overflow-hidden mb-5">
          {reducedMotion ? (
            <motion.div
              className="h-full w-full bg-gradient-to-r from-yellow-400/70 to-emerald-400/70"
              animate={{ opacity: [0.4, 0.9, 0.4] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
            />
          ) : (
            <motion.div
              className="h-full w-1/2 rounded-full bg-gradient-to-r from-yellow-400 via-emerald-400 to-yellow-400"
              initial={{ x: '-100%' }}
              animate={{ x: '220%' }}
              transition={{ duration: 1.35, repeat: Infinity, ease: [0.4, 0, 0.2, 1] }}
            />
          )}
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
