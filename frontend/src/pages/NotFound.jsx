import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import usePageMeta from '../hooks/usePageMeta'

export default function NotFound({
  title = 'Page Not Found',
  description = 'The link you followed may be broken, the room code might be incorrect, or the page has moved.',
}) {
  const reducedMotion = useReducedMotion()

  usePageMeta({
    title,
    description: 'The requested page could not be found on CodeCollab.',
    noindex: true,
  })

  return (
    <div className="min-h-screen bg-[#07080d] text-slate-100 flex items-center justify-center relative overflow-hidden px-6">
      {/* Subtle radial vignette */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(255, 255, 255, 0.06) 0%, rgba(16, 185, 129, 0.04) 28%, transparent 64%)',
        }}
      />

      {/* Large blurred 404 numerals */}
      <motion.div
        aria-hidden="true"
        initial={reducedMotion ? { opacity: 0.9 } : { opacity: 0, scale: 0.96 }}
        animate={
          reducedMotion
            ? { opacity: 0.9 }
            : { opacity: 1, scale: [1, 1.015, 1] }
        }
        transition={{
          opacity: { duration: 0.5, ease: [0.16, 1, 0.3, 1] },
          scale: { duration: 6, repeat: Infinity, ease: 'easeInOut' },
        }}
        className="absolute inset-0 flex items-center justify-center pointer-events-none select-none"
      >
        <span className="absolute text-[11rem] sm:text-[16rem] md:text-[22rem] font-black leading-none tracking-[-0.06em] text-white/[0.08] blur-[28px]">
          404
        </span>
        <span className="relative text-[11rem] sm:text-[16rem] md:text-[22rem] font-black leading-none tracking-[-0.06em] bg-gradient-to-b from-white/25 via-white/10 to-transparent bg-clip-text text-transparent blur-[6px]">
          404
        </span>
      </motion.div>

      {/* Foreground content */}
      <motion.div
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 max-w-md w-full text-center"
      >
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white mb-3">
          {title}
        </h1>
        <p className="text-slate-400 text-sm leading-relaxed mb-8">
          {description}
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            to="/dashboard"
            className="w-full sm:w-auto px-6 py-2.5 rounded-full bg-white text-slate-950 hover:bg-slate-200 font-semibold text-sm transition-colors"
          >
            Go to Dashboard
          </Link>
          <Link
            to="/"
            className="w-full sm:w-auto px-6 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-200 font-medium text-sm transition-colors"
          >
            Back Home
          </Link>
        </div>
      </motion.div>
    </div>
  )
}
