import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { FiArrowRight, FiX } from 'react-icons/fi'
import { useAuth } from '../context/AuthContext'
import EntryHeader from '../components/EntryHeader'
import usePageMeta from '../hooks/usePageMeta'
import LanguageShelf from '../components/LanguageShelf'
import RoomPreview from '../components/RoomPreview'

export default function Landing() {
  const { user } = useAuth()
  const demo = useRef(null)
  usePageMeta()
  return (
    <div className="entry entry-with-guide">
      <EntryHeader>
        <Link className="entry-guide" to="/how-it-works">How it works</Link>
      </EntryHeader>
      <main className="entry-home" data-main-content tabIndex={-1}>
        <div className="entry-copy">
          <h1>Pick a <span>language</span></h1>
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
