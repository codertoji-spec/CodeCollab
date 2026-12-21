import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { FiArrowRight, FiX, FiCode, FiLogOut } from 'react-icons/fi'
import { useAuth } from '../context/AuthContext'
import { formatUsername } from '../utils/format'
import usePageMeta from '../hooks/usePageMeta'
import LanguageShelf from '../components/LanguageShelf'
import RoomPreview from '../components/RoomPreview'
import './Landing.css'

function Account() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const trigger = useRef(null)
  const panel = useRef(null)
  useEffect(() => {
    if (!open) return
    function outside(event) {
      if (!panel.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])

  if (!user) return <Link className="entry-login" to="/login">Sign in</Link>
  return (
    <div ref={panel} className="relative" onKeyDown={event => {
      if (event.key === 'Escape') {
        setOpen(false)
        trigger.current.focus()
      }
    }}>
      <button ref={trigger} className="entry-avatar" aria-label="User profile menu"
        aria-expanded={open} onClick={() => setOpen(!open)}>
        {user.avatar_url ? <img src={user.avatar_url} alt="" /> : formatUsername(user.username)[0] || 'U'}
      </button>
      {open && <div className="entry-profile">
        <strong className="block truncate">{user.username}</strong>
        <p className="truncate">{user.email}</p>
        <button onClick={() => { setOpen(false); logout() }}><FiLogOut /> Sign out</button>
      </div>}
    </div>
  )
}

export default function Landing() {
  const { user } = useAuth()
  const demo = useRef(null)
  usePageMeta()
  return (
    <div className="entry">

      <header className="entry-bar">
        <Link className="entry-brand" to="/"><FiCode strokeWidth={2.4} /> CodeCollab</Link>
        <nav aria-label="Main">
          <Link className="entry-guide" to="/help">How it works</Link>
          <Account />
        </nav>
      </header>
      <main data-main-content tabIndex={-1}>
        <div className="entry-copy">
          <h1>Pick a language</h1>
          <p className="entry-intro">Write, chat and run code together in multiple languages, right in your browser.</p>
          <Link to={user ? '/dashboard' : '/login'} className="entry-start">
            {user ? 'Open dashboard' : 'Start coding free'} <FiArrowRight />
          </Link>
        </div>
        <LanguageShelf />
      </main>
      <dialog ref={demo} className="entry-demo" aria-label="Editor demo">
        <button aria-label="Close demo" onClick={() => demo.current.close()}><FiX /></button>
        <RoomPreview />
      </dialog>
      <footer>
        <span>CodeCollab</span>
        <button onClick={() => demo.current.showModal()}>Editor demo</button>
        <Link to="/help">Help</Link>
        <Link to="/privacy">Privacy policy</Link>
      </footer>
    </div>
  )
}
