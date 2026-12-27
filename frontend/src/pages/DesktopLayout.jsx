import { useEffect, useRef, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import {
  FiArrowRight, FiCode, FiEdit2, FiGrid, FiLogOut, FiMoon, FiMoreHorizontal,
  FiShare2, FiSun, FiTrash2, FiBookOpen, FiHelpCircle
} from 'react-icons/fi'
import { formatUsername } from '../utils/format'
import { getLangDisplay } from '../utils/languages'
import { Book } from './LanguageBook'
import './DesktopDashboard.css'

function Options({ label, icon, children }) {
  const panel = useRef(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    function dismiss(e) {
      if (!panel.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])
  return <div className="desk-options" ref={panel}
    onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}
    onKeyDown={e => {
      if (e.key === 'Escape') {
        setOpen(false)
        panel.current.firstElementChild.focus()
      }
    }}>
    <button aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}>{icon}</button>
    {open && <div className="desk-menu" onClick={() => setOpen(false)}>{children}</div>}
  </div>
}

export function RoomCard({ room, enter, rename, invite, remove, showTime }) {
  const date = new Date(room.created_at)
  return <article className="desk-room">
    <button className="desk-open" onClick={() => enter(room)}>
      <Book language={room.language} />
      <span>
        <strong title={room.name}>{room.name}</strong>
        <small>{getLangDisplay(room.language)}
          <time title={date.toLocaleString()}>{date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}{showTime && ' · ' + date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time>
        </small>
      </span>
      <FiArrowRight />
    </button>
    <Options label={'Actions for ' + room.name} icon={<FiMoreHorizontal />}>
      <button onClick={() => rename(room)}><FiEdit2 />Rename room</button>
      <button onClick={() => invite(room)}><FiShare2 />Share room</button>
      <button onClick={() => remove(room)}><FiTrash2 />Delete room</button>
    </Options>
  </article>
}

export function DesktopLayout({ user, logout, children }) {
  const name = formatUsername(user?.username)
  const [light, setLight] = useState(() => localStorage.getItem('cc_desk_theme') === 'light')
  function toggle() {
    localStorage.setItem('cc_desk_theme', light ? 'dark' : 'light')
    setLight(!light)
  }
  return <div className="desk" data-light={light}>
    <header><nav>
      <Link to="/" className="desk-brand"><FiCode />CodeCollab</Link>
      <NavLink to="/dashboard"><FiGrid />Dashboard</NavLink>
      <NavLink to="/my-rooms"><FiBookOpen />My rooms</NavLink>
      <button aria-label={light ? 'Use dark theme' : 'Use light theme'} onClick={toggle}>{light ? <FiMoon /> : <FiSun />}</button>
      <Options label="User profile menu" icon={user?.avatar_url ? <img src={user.avatar_url} alt="" /> : name[0]}>
        <strong>{user?.username}</strong><small>{user?.email}</small>
        <button onClick={logout}><FiLogOut />Sign out</button>
      </Options>
    </nav></header>
    <main data-main-content tabIndex={-1}>
      {children}
    </main>
    <footer><span>© 2026 CodeCollab</span><Link to="/privacy">Privacy Policy</Link><Link to="/help"><FiHelpCircle />Help</Link></footer>
  </div>
}
