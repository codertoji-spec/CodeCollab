import { useEffect, useRef, useState } from 'react'
import { SiClojure, SiCoffeescript, SiD, SiFortran } from 'react-icons/si'
import { TbSql } from 'react-icons/tb'
import { LANGUAGES, getLangDisplay } from '../utils/languages'
import './LanguageShelf.css'

const icons = { coffeescript: SiCoffeescript, clojure: SiClojure, d: SiD, fortran: SiFortran, sql: TbSql }
const count = LANGUAGES.length
const wrap = index => (index + count) % count
const middle = Math.floor(count / 2)

export default function LanguageShelf() {
  const [selected, setSelected] = useState(LANGUAGES.indexOf('python'))
  const [paused, setPaused] = useState(false)
  const [touching, setTouching] = useState(false)
  const shelf = useRef(null)
  const start = useRef(null)

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let timer
    function schedule() {
      clearTimeout(timer)
      if (paused || touching || document.hidden || motion.matches || shelf.current.querySelector(':focus-visible')) return
      timer = setTimeout(() => setSelected(index => wrap(index + 1)), 3000)
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    motion.addEventListener('change', schedule)
    const node = shelf.current
    node.addEventListener('focusin', schedule)
    node.addEventListener('focusout', schedule)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', schedule)
      motion.removeEventListener('change', schedule)
      node.removeEventListener('focusin', schedule)
      node.removeEventListener('focusout', schedule)
    }
  }, [selected, paused, touching])

  useEffect(() => {
    function navigate(event) {
      if (event.target !== document.body && !shelf.current.contains(event.target)) return
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || event.altKey || event.metaKey || event.ctrlKey) return
      event.preventDefault()
      const index = wrap(selected + (event.key === 'ArrowRight' ? 1 : -1))
      setSelected(index)
      if (event.target !== document.body) shelf.current.children[index].focus({ preventScroll: true })
    }
    document.addEventListener('keydown', navigate)
    return () => document.removeEventListener('keydown', navigate)
  }, [selected])

  function endTouch(event) {
    setTouching(false)
    if (!start.current) return
    const touch = event.changedTouches[0]
    const dx = touch.clientX - start.current.clientX
    const dy = touch.clientY - start.current.clientY
    start.current = null
    if (Math.abs(dx) > 32 && Math.abs(dx) > Math.abs(dy)) {
      if (event.cancelable) event.preventDefault()
      setSelected(index => wrap(index + (dx < 0 ? 1 : -1)))
    } else if (event.cancelable && Math.hypot(dx, dy) < 10) {
      // A browser may suppress the first synthetic click after a swipe.
      event.preventDefault()
      event.target.closest('button')?.click()
    }
  }

  return (
    <div ref={shelf} className="language-shelf" role="group" aria-label="Browse languages"
      onTouchStart={event => {
        start.current = event.touches.length === 1 ? event.touches[0] : null
        setTouching(true)
      }}
      onTouchCancel={() => { start.current = null; setTouching(false) }}
      onTouchEnd={endTouch}>
      {LANGUAGES.map((key, index) => {
        // Keep neighbours together when crossing the first/last language.
        const offset = wrap(index - selected + middle) - middle
        const active = offset === 0
        const shift = offset * 20 + (offset > 0 ? 82 : 0)
        const name = getLangDisplay(key)
        const Icon = icons[key]
        const action = paused ? 'Resume slideshow' : 'Pause slideshow'
        return (
          <button key={key} type="button" className="language-book"
            aria-label={active ? name + ' — ' + action : name}
            aria-pressed={active} tabIndex={active ? 0 : -1}
            style={{
              transform: `translateX(${shift}%) rotateY(${active ? 0 : 90}deg)`,
              zIndex: count - Math.abs(offset),
              visibility: Math.abs(offset) > middle - 2 ? 'hidden' : 'visible',
            }}
            onClick={() => active ? setPaused(value => !value) : setSelected(index)}>
            <span className="book-spine">{name}</span>
            <span className="book-cover">
              {name}
              {Icon ? <Icon aria-hidden="true" /> : (
                <svg aria-hidden="true"><use href={`/language-marks.svg#${key}`} /></svg>
              )}
              <small>CodeCollab</small>
            </span>
          </button>
        )
      })}
    </div>
  )
}
