import { useId, useLayoutEffect, useRef, useState } from 'react'
import { FiCheck, FiChevronDown } from 'react-icons/fi'
import { Book } from './LanguageBook'
import './DesktopSelect.css'

export default function DesktopSelect({ label, value, onChange, options, caption }) {
  const id = useId()
  const root = useRef(null)
  const list = useRef(null)
  const search = useRef({ text: '', time: 0 })
  const [cursor, setCursor] = useState(null)
  const selected = options.findIndex(item => item.value === value)
  const open = cursor !== null

  function close() {
    setCursor(null)
    search.current.text = ''
  }

  function choose(index) {
    onChange(options[index].value)
    close()
    root.current.firstElementChild.focus({ preventScroll: true })
  }

  useLayoutEffect(() => {
    if (!open) return
    const popup = list.current
    const limit = caption ? 380 : 400
    function position() {
      const rect = root.current.getBoundingClientRect()
      const below = window.innerHeight - rect.bottom - 16
      const above = rect.top - 16
      const up = below < Math.min(limit, popup.scrollHeight + 2) && above > below
      popup.dataset.up = String(up)
      popup.style.maxHeight = Math.min(limit, Math.max(0, up ? above : below)) + 'px'
    }
    function outside(e) {
      if (!root.current.contains(e.target)) close()
    }
    position()
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position)
    document.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position)
      document.removeEventListener('pointerdown', outside)
    }
  }, [open, caption])

  useLayoutEffect(() => {
    if (open) document.getElementById(id + '-' + cursor)?.scrollIntoView({ block: 'nearest' })
  }, [cursor, id, open])

  function keyDown(e) {
    if (e.ctrlKey || e.metaKey) return
    const last = options.length - 1
    const current = cursor ?? selected
    switch (e.key) {
      case 'Escape':
        if (!open) return
        close()
        break
      case 'Tab':
        close()
        return
      case 'Enter':
      case ' ':
        if (open) choose(cursor)
        else setCursor(selected)
        break
      case 'ArrowDown': setCursor(open ? Math.min(last, current + 1) : selected); break
      case 'ArrowUp': setCursor(open ? Math.max(0, current - 1) : selected); break
      case 'Home': setCursor(0); break
      case 'End': setCursor(last); break
      default: {
        if (e.key.length !== 1 || e.altKey) return
        const previous = search.current
        const key = e.key.toLowerCase()
        const prefix = e.timeStamp - previous.time < 700 ? previous.text : ''
        const text = prefix === key ? key : prefix + key
        search.current = { text, time: e.timeStamp }
        for (let i = 0; i <= last; i++) {
          const index = (current + i + (text.length === 1 ? 1 : 0)) % options.length
          if (options[index].label.toLowerCase().startsWith(text)) {
            setCursor(index)
            break
          }
        }
      }
    }
    e.preventDefault()
  }

  return <div className="desk-select" ref={root}>
    <button type="button" role="combobox" aria-label={label} aria-expanded={open}
      aria-controls={open ? id : undefined} aria-activedescendant={open ? id + '-' + cursor : undefined}
      onClick={() => open ? close() : setCursor(selected)} onKeyDown={keyDown}
      onBlur={e => { if (!root.current.contains(e.relatedTarget)) close() }}>
      <span>{caption || options[selected].label}</span> <FiChevronDown aria-hidden="true" />
    </button>
    {open && <div className="desk-list" role="listbox" id={id} aria-label={label} ref={list}
      onMouseDown={e => e.preventDefault()}>
      {options.map((item, index) => <div role="presentation" key={item.value}>
        {item.group && options[index - 1]?.group !== item.group &&
          <div className="desk-category" aria-hidden="true">{item.group}</div>}
        <div role="option" id={id + '-' + index} aria-selected={index === selected}
          data-active={cursor === index} onClick={() => choose(index)}>
          {item.language && <Book language={item.language} />}
          {item.label}
          {index === selected && <FiCheck aria-hidden="true" />}
        </div>
      </div>)}
    </div>}
  </div>
}
