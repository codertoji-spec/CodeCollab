import { useRef } from 'react'
import DesktopSelect from './DesktopSelect'
import { Link } from 'react-router-dom'
import { FiArrowRight, FiCheck, FiChevronLeft, FiChevronRight, FiLogIn, FiPlus, FiBookOpen } from 'react-icons/fi'
import { DesktopLayout, RoomCard } from './DesktopLayout'
import { formatUsername } from '../utils/format'
import { LANGUAGES, getLangDisplay, getLanguagesByCategory } from '../utils/languages'
import { Book } from './LanguageBook'
import DeskArt from './DeskArt'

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
      rooms.slice(0, 5).map(room => <RoomCard key={room.id} room={room}
        enter={enter} rename={rename} invite={invite} remove={remove} />)}
  </section>
}

const languages = Object.entries(getLanguagesByCategory()).flatMap(([group, keys]) =>
  keys.map(key => ({ value: key, label: getLangDisplay(key), language: key, group }))
)
// Keep the most common choices together around the default book.
const featured = ['cpp', 'java', 'javascript', 'python', 'typescript']
const shelf = [...featured, ...LANGUAGES.filter(key => !featured.includes(key))]
function Languages({ value, choose }) {
  const touch = useRef(null)
  const index = shelf.indexOf(value)
  const at = n => shelf[(index + n + shelf.length) % shelf.length]
  return <fieldset>
    <div className="desk-title">
      <span>Language</span>
      <DesktopSelect label="All languages" caption="All languages" value={value}
        options={languages} onChange={choose} />
    </div>
    <div className="desk-picker">
      <button type="button" aria-label="Previous language" onClick={() => choose(at(-1))}><FiChevronLeft /></button>
      <div className="desk-track"
        onTouchStart={e => { touch.current = e.touches.length === 1 ? e.touches[0] : null }}
        onTouchCancel={() => { touch.current = null }}
        onTouchEnd={e => {
          if (!touch.current) return
          const dx = e.changedTouches[0].clientX - touch.current.clientX
          const dy = e.changedTouches[0].clientY - touch.current.clientY
          touch.current = null
          if (Math.abs(dx) > 30 && Math.abs(dx) > Math.abs(dy)) choose(at(dx < 0 ? 1 : -1))
        }}>
        {/* Keep two books beyond each edge for animated one- and two-place moves. */}
        {[-4, -3, -2, -1, 0, 1, 2, 3, 4].map(offset => {
          const language = at(offset)
          const hidden = Math.abs(offset) > 2
          return <button type="button" key={language} data-distance={Math.abs(offset)} aria-pressed={!offset}
            style={{ '--position': offset }} aria-hidden={hidden} tabIndex={hidden ? -1 : 0}
            aria-label={getLangDisplay(language)} title={getLangDisplay(language)} onClick={() => choose(language)}>
            <Book language={language} />{!offset && <i><FiCheck /></i>}
          </button>
        })}
      </div>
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
        <Languages value={form.language} choose={language => {
          setForm({ ...form, language })
          localStorage.setItem('cc_dashboard_language', language)
        }} />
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
  return <DesktopLayout user={user} logout={logout}>
      <div className="desk-intro">
        <div><h1>Welcome back, <span>{name}</span></h1>
          <p>Pick up where you left off or start a new room.</p>
        </div>
        <DeskArt />
      </div>
      <div className="desk-columns"><RoomList {...props} /><StartRoom {...props} /></div>
  </DesktopLayout>
}
