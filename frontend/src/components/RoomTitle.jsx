import { useId, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import ShinyText from './ShinyText'

export default function RoomTitle({ name, isEditor, saveStatus, theme }) {
  const accessId = useId()
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const reducedMotion = useReducedMotion()
  const showAccess = hovered || focused
  const showSaveWarning = saveStatus === 'Changes unsaved' || saveStatus.startsWith('Session ended')
  const light = theme === 'light'

  return (
    <div className="min-w-0">
      <div className="relative">
        <h1
          tabIndex={0}
          aria-describedby={accessId}
          className="max-w-[min(46vw,18rem)] rounded text-xl font-extrabold leading-7 tracking-tight focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-primary"
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              setHovered(false)
              setFocused(false)
            }
          }}
        >
          <ShinyText
            text={name}
            speed={2.5}
            color={light ? '#51493c' : '#b5b5b5'}
            shineColor={light ? '#17140f' : '#ffffff'}
            disabled={reducedMotion || !showAccess}
            className="max-w-full truncate align-bottom"
          />
        </h1>
        <span
          id={accessId}
          role="tooltip"
          className={showAccess
            ? `absolute start-0 top-full z-50 mt-2 whitespace-nowrap rounded-md border px-2 py-1 text-xs ${light ? 'border-stone-300 bg-white text-stone-700' : 'border-white/15 bg-neutral-900 text-neutral-200'}`
            : 'sr-only'}
        >
          {isEditor ? 'Editor access' : 'Viewer access'}
        </span>
      </div>
      {saveStatus && (isEditor || showSaveWarning) && (
        <span role="status" className={showSaveWarning ? 'block text-xs text-accent-yellow' : 'sr-only'}>{saveStatus}</span>
      )}
    </div>
  )
}
