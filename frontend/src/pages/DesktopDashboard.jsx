import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  FiArrowRight, FiCheck, FiChevronDown, FiChevronLeft, FiChevronRight, FiCode,
  FiEdit2, FiGrid, FiLogIn, FiLogOut, FiMoon, FiMoreHorizontal, FiPlus,
  FiShare2, FiSun, FiTrash2, FiBookOpen, FiHelpCircle
} from 'react-icons/fi'
import { formatUsername } from '../utils/format'
import { LANGUAGES, getLangDisplay, getLanguagesByCategory } from '../utils/languages'
import { Book } from './LanguageBook'
import DeskArt from './DeskArt'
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

function RoomList({ rooms, listStatus, retry, enter, rename, invite, remove }) {
  return <section className="desk-recent">
    <div className="desk-title">
      <h2>Recent rooms</h2>
      <Link to="/my-rooms">View all <FiArrowRight /></Link>
    </div>
    {listStatus === 'loading' ? <p role="status">Loading rooms…</p> :
      listStatus === 'error' ? <p role="alert">Couldn’t load rooms. <button onClick={retry}>Try again</button></p> :
      !rooms.length ? <div className="desk-empty">
        <FiBookOpen size={36} /><h3>No rooms yet</h3>
        <p>Create your first room or join a teammate with a code.</p>
      </div> :
      rooms.slice(0, 3).map(room => {
        const date = new Date(room.created_at)
        return <article key={room.id}>
          <button className="desk-open" onClick={() => enter(room)}>
            <Book language={room.language} />
            <span>
              <strong>{room.name}</strong>
              <small>{getLangDisplay(room.language)}
                <time title={date.toLocaleString()}>{date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</time>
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
      })}
  </section>
}

const groups = getLanguagesByCategory()
// Keep the most common choices together around the default book.
const featured = ['cpp', 'java', 'javascript', 'python', 'typescript']
const shelf = [...featured, ...LANGUAGES.filter(key => !featured.includes(key))]
function Languages({ value, choose }) {
  const index = shelf.indexOf(value)
  const at = n => shelf[(index + n + shelf.length) % shelf.length]
  return <fieldset>
    <div className="desk-title">
      <span>Language</span>
      <label>All languages <FiChevronDown />
        <select aria-label="All languages" value={value} onChange={e => choose(e.target.value)}>
          {Object.entries(groups).map(([name, keys]) => <optgroup key={name} label={name}>
            {keys.map(key => <option key={key} value={key}>{getLangDisplay(key)}</option>)}
          </optgroup>)}
        </select>
      </label>
    </div>
    <div className="desk-picker">
      <button type="button" aria-label="Previous language" onClick={() => choose(at(-1))}><FiChevronLeft /></button>
      {[-2, -1, 0, 1, 2].map(offset => {
        const language = at(offset)
        return <button type="button" key={offset} aria-pressed={!offset}
          aria-label={getLangDisplay(language)} title={getLangDisplay(language)} onClick={() => choose(language)}>
          <Book language={language} />{!offset && <i><FiCheck /></i>}
        </button>
      })}
      <button type="button" aria-label="Next language" onClick={() => choose(at(1))}><FiChevronRight /></button>
    </div>
    <output>{getLangDisplay(value)}</output>
  </fieldset>
}

function StartRoom({ form, setForm, code, setCode, loading, error, tab, changeTab, create, join }) {
  const creating = tab === 'create'
  return <section className="desk-start" aria-label="Start coding">
    <div className="desk-tabs">
      <button aria-pressed={creating} onClick={() => changeTab('create')}><FiPlus />New room</button>
      <button aria-pressed={!creating} onClick={() => changeTab('join')}><FiLogIn />Join room</button>
    </div>
    <form onSubmit={creating ? create : join}>
      {creating ? <>
        <label>Room name
          <input required maxLength={100} value={form.name} placeholder="Give your room a name"
            onChange={e => setForm({ ...form, name: e.target.value })} />
        </label>
        <Languages value={form.language} choose={language => setForm({ ...form, language })} />
      </> : <>
        <label>Room code
          <input required maxLength={10} value={code} placeholder="XXXXXX"
            onChange={e => setCode(e.target.value.toUpperCase())} />
        </label>
        <p>Enter the code from your invitation to join your team.</p>
      </>}
      {error && <p role="alert">{error}</p>}
      <button className="desk-submit" disabled={loading}>
        {loading ? 'Opening…' : creating ? 'Create room' : 'Join room'} <FiArrowRight />
      </button>
    </form>
  </section>
}

export default function DesktopDashboard(props) {
  const { user, logout } = props
  const name = formatUsername(user?.username)
  const [light, setLight] = useState(() => localStorage.getItem('cc_desk_theme') === 'light')
  function toggle() {
    localStorage.setItem('cc_desk_theme', light ? 'dark' : 'light')
    setLight(!light)
  }
  return <div className="desk" data-light={light}>
    <header><nav>
      <Link to="/" className="desk-brand"><FiCode />CodeCollab</Link>
      <Link to="/dashboard" aria-current="page"><FiGrid />Dashboard</Link>
      <Link to="/my-rooms"><FiBookOpen />My rooms</Link>
      <button aria-label={light ? 'Use dark theme' : 'Use light theme'} onClick={toggle}>{light ? <FiMoon /> : <FiSun />}</button>
      <Options label="User profile menu" icon={user?.avatar_url ? <img src={user.avatar_url} alt="" /> : name[0]}>
        <strong>{user?.username}</strong><small>{user?.email}</small>
        <button onClick={logout}><FiLogOut />Sign out</button>
      </Options>
    </nav></header>
    <main data-main-content tabIndex={-1}>
      <div className="desk-intro">
        <div><h1>Welcome back, <span>{name}</span></h1>
          <p>Pick up where you left off or start a new room.</p>
        </div>
        <DeskArt />
      </div>
      <div className="desk-columns"><RoomList {...props} /><StartRoom {...props} /></div>
    </main>
    <footer><span>© 2026 CodeCollab</span><Link to="/privacy">Privacy Policy</Link><Link to="/help"><FiHelpCircle />Help</Link></footer>
  </div>
}
