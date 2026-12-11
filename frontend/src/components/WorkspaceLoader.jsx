import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'

const SIZE_CONFIG = {
  sm: {
    container: 'w-20 h-20',
    titleClass: 'text-sm leading-tight font-medium',
    subtitleClass: 'text-xs leading-relaxed',
    spacing: 'space-y-2',
    maxWidth: 'max-w-52',
  },
  md: {
    container: 'w-32 h-32',
    titleClass: 'text-base leading-snug font-medium',
    subtitleClass: 'text-sm leading-relaxed',
    spacing: 'space-y-3',
    maxWidth: 'max-w-64',
  },
  lg: {
    container: 'w-40 h-40',
    titleClass: 'text-lg leading-tight font-semibold',
    subtitleClass: 'text-base leading-relaxed',
    spacing: 'space-y-4',
    maxWidth: 'max-w-72',
  },
}

export default function WorkspaceLoader({
  title = 'Loading workspace…',
  subtitle = 'Syncing editor, Yjs state & PQ-E2E tunnel',
  size = 'md',
}) {
  const reducedMotion = useReducedMotion()
  const config = SIZE_CONFIG[size] || SIZE_CONFIG.md

  return (
    <div
      role="status"
      aria-live="polite"
      className="h-screen w-full bg-dark-900 flex flex-col items-center justify-center gap-8 p-8"
    >
      {/* Multi-ring Loader (adapted from 21st.dev @kokonutd/loader) */}
      <motion.div
        animate={reducedMotion ? undefined : { scale: [1, 1.02, 1] }}
        transition={{
          duration: 4,
          repeat: Number.POSITIVE_INFINITY,
          ease: [0.4, 0, 0.6, 1],
        }}
        className={`relative ${config.container}`}
      >
        {/* Outer ring with shimmer */}
        <motion.div
          animate={reducedMotion ? undefined : { rotate: [0, 360] }}
          transition={{
            duration: 3,
            repeat: Number.POSITIVE_INFINITY,
            ease: 'linear',
          }}
          className="absolute inset-0 rounded-full"
          style={{
            background:
              'conic-gradient(from 0deg, transparent 0deg, rgb(250, 204, 21) 90deg, transparent 180deg)',
            mask: 'radial-gradient(circle at 50% 50%, transparent 35%, black 37%, black 39%, transparent 41%)',
            WebkitMask:
              'radial-gradient(circle at 50% 50%, transparent 35%, black 37%, black 39%, transparent 41%)',
            opacity: 0.85,
          }}
        />

        {/* Primary animated ring with gradient */}
        <motion.div
          animate={reducedMotion ? undefined : { rotate: [0, 360] }}
          transition={{
            duration: 2.5,
            repeat: Number.POSITIVE_INFINITY,
            ease: [0.4, 0, 0.6, 1],
          }}
          className="absolute inset-0 rounded-full"
          style={{
            background:
              'conic-gradient(from 0deg, transparent 0deg, rgb(255, 255, 255) 120deg, rgba(255, 255, 255, 0.45) 240deg, transparent 360deg)',
            mask: 'radial-gradient(circle at 50% 50%, transparent 42%, black 44%, black 48%, transparent 50%)',
            WebkitMask:
              'radial-gradient(circle at 50% 50%, transparent 42%, black 44%, black 48%, transparent 50%)',
            opacity: 0.9,
          }}
        />

        {/* Secondary counter-rotating ring */}
        <motion.div
          animate={reducedMotion ? undefined : { rotate: [0, -360] }}
          transition={{
            duration: 4,
            repeat: Number.POSITIVE_INFINITY,
            ease: [0.4, 0, 0.6, 1],
          }}
          className="absolute inset-0 rounded-full"
          style={{
            background:
              'conic-gradient(from 180deg, transparent 0deg, rgba(16, 185, 129, 0.8) 45deg, transparent 90deg)',
            mask: 'radial-gradient(circle at 50% 50%, transparent 52%, black 54%, black 56%, transparent 58%)',
            WebkitMask:
              'radial-gradient(circle at 50% 50%, transparent 52%, black 54%, black 56%, transparent 58%)',
            opacity: 0.5,
          }}
        />

        {/* Accent arc */}
        <motion.div
          animate={reducedMotion ? undefined : { rotate: [0, 360] }}
          transition={{
            duration: 3.5,
            repeat: Number.POSITIVE_INFINITY,
            ease: 'linear',
          }}
          className="absolute inset-0 rounded-full"
          style={{
            background:
              'conic-gradient(from 270deg, transparent 0deg, rgba(255, 255, 255, 0.45) 20deg, transparent 40deg)',
            mask: 'radial-gradient(circle at 50% 50%, transparent 61%, black 62%, black 63%, transparent 64%)',
            WebkitMask:
              'radial-gradient(circle at 50% 50%, transparent 61%, black 62%, black 63%, transparent 64%)',
            opacity: 0.55,
          }}
        />
      </motion.div>

      {/* Breathing Typography */}
      <motion.div
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          delay: 0.15,
          duration: 0.6,
          ease: [0.4, 0, 0.2, 1],
        }}
        className={`text-center ${config.spacing} ${config.maxWidth}`}
      >
        <h2 className={`${config.titleClass} text-white/90 tracking-[-0.02em] antialiased`}>
          <motion.span
            animate={reducedMotion ? undefined : { opacity: [0.95, 0.7, 0.95] }}
            transition={{
              duration: 3,
              repeat: Number.POSITIVE_INFINITY,
              ease: [0.4, 0, 0.6, 1],
            }}
          >
            {title}
          </motion.span>
        </h2>

        <p className={`${config.subtitleClass} font-normal text-white/55 tracking-[-0.01em] antialiased`}>
          <motion.span
            animate={reducedMotion ? undefined : { opacity: [0.65, 0.4, 0.65] }}
            transition={{
              duration: 4,
              repeat: Number.POSITIVE_INFINITY,
              ease: [0.4, 0, 0.6, 1],
            }}
          >
            {subtitle}
          </motion.span>
        </p>
      </motion.div>

      <Link
        to="/dashboard"
        className="text-xs text-slate-500 hover:text-slate-200 transition-colors"
      >
        ← Back to Dashboard
      </Link>
    </div>
  )
}
