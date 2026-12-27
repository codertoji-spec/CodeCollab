import { useId, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import ShinyText from './ShinyText'

export default function RoomTitle({ name, isEditor, saveStatus }) {
  const accessId = useId()
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const reducedMotion = useReducedMotion()
  const showAccess = hovered || focused
  const showSaveWarning = saveStatus === 'Changes unsaved' || saveStatus.startsWith('Session ended')

  return (
    <div className="min-w-0">
      <div className="relative">
        <h1
          tabIndex={0}
          aria-describedby={accessId}
          className="room-title"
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
            color="var(--ink)"
            shineColor="var(--accent)"
            disabled={reducedMotion || !showAccess}
            className="max-w-full truncate align-bottom"
          />
        </h1>
        <span
          id={accessId}
          role="tooltip"
          className={showAccess ? 'room-tooltip' : 'sr-only'}
        >
          {isEditor ? 'Editor access' : 'Viewer access'}
        </span>
      </div>
      {saveStatus && (isEditor || showSaveWarning) && (
        <span role="status" className={showSaveWarning ? 'room-save-warning' : 'sr-only'}>{saveStatus}</span>
      )}
    </div>
  )
}
