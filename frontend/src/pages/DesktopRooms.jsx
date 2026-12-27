import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FiBookOpen, FiChevronDown, FiPlus, FiSearch } from 'react-icons/fi'
import { DesktopLayout, RoomCard } from './DesktopLayout'
import { getLangDisplay } from '../utils/languages'
import './DesktopRooms.css'

const sorting = {
  'Newest first': (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  'Oldest first': (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at),
  'Name A–Z': (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }),
}

export default function DesktopRooms({ user, logout, rooms, loading, failed, retry, ...actions }) {
  const [query, setQuery] = useState('')
  const [language, setLanguage] = useState('')
  const [sort, setSort] = useState('Newest first')
  const languages = [...new Set(rooms.map(room => room.language))]
    .sort((a, b) => getLangDisplay(a).localeCompare(getLangDisplay(b)))
  const active = languages.includes(language) ? language : ''
  const term = query.trim().toLowerCase()
  const matches = rooms.filter(room =>
    (!active || room.language === active) && room.name.toLowerCase().includes(term)
  ).sort(sorting[sort])

  return <DesktopLayout user={user} logout={logout}>
    <section className="room-library">
      <div className="desk-title">
        <h1>My <span>rooms</span></h1>
        <Link to="/dashboard"><FiPlus size={20} />New room</Link>
      </div>
      {loading ? <p role="status">Loading rooms…</p> :
        failed ? <p role="alert">Couldn’t load your rooms. <button onClick={retry}>Try again</button></p> :
        !rooms.length ? <div className="desk-empty">
          <FiBookOpen size={40} /><h3>No rooms yet</h3>
          <p>Create a room or join one from the dashboard.</p>
        </div> : <>
          <div className="library-tools">
            <label><FiSearch />
              <input aria-label="Search rooms" type="search" placeholder="Search rooms" value={query}
                onChange={e => setQuery(e.target.value)} />
            </label>
            <label>
              <select aria-label="Filter by language" value={active} onChange={e => setLanguage(e.target.value)}>
                <option value="">All languages</option>
                {languages.map(key => <option key={key} value={key}>{getLangDisplay(key)}</option>)}
              </select>
              <FiChevronDown />
            </label>
            <label>
              <select aria-label="Sort rooms" value={sort} onChange={e => setSort(e.target.value)}>
                {Object.keys(sorting).map(key => <option key={key}>{key}</option>)}
              </select>
              <FiChevronDown />
            </label>
          </div>
          <div className="library-count">
            <span role="status">{matches.length} {matches.length === 1 ? 'room' : 'rooms'}</span>
            {(active || query) && <button onClick={() => { setQuery(''); setLanguage('') }}>Clear filters</button>}
          </div>
          {matches.length ? <div className="library-grid">
            {matches.map(room => <RoomCard key={room.id} room={room} showTime {...actions} />)}
          </div> : <div className="desk-empty">
            <FiSearch size={32} /><h3>No matching rooms</h3>
            <p>Try another room name or language.</p>
          </div>}
        </>}
    </section>
  </DesktopLayout>
}
