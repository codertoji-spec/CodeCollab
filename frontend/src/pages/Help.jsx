import { Link, useSearchParams } from 'react-router-dom'
import { FiArrowRight, FiArrowUpRight, FiPlus, FiSearch } from 'react-icons/fi'
import EntryHeader from '../components/EntryHeader'
import './Help.css'
import usePageMeta from '../hooks/usePageMeta'

const questions = [
  ['How do I create a workspace?', 'Open the dashboard, choose a language, name your room and select Launch Workspace.'],
  ['How do I run code with a teammate?', 'Choose a language in the editor and select Run. On a phone, open the menu beside the language icon. Use the output panel to enter input while the program runs, or select Stop to end it.'],
  ['How do invitation codes work?', 'Give collaborators the editor code to write and run code, or the viewer code to follow along and chat. The creator can replace both codes in Share Workspace.'],
  ['How do I save and restore code?', 'Wait for Saved in the editor before closing the tab. Open History to save a named snapshot or restore an earlier version.'],
  ['How do I recover my password?', 'On the sign-in screen, select Forgot password and enter your account email. Use the link in your inbox to choose a new password.'],
]
const pages = [
  ['Home', '/', 'CodeCollab introduction'],
  ['How it works', '/how-it-works', 'Walk through your first room and run code'],
  ['Sign in', '/login', 'Register or recover your account'],
  ['Dashboard', '/dashboard', 'Create or join a workspace'],
  ['My Rooms', '/my-rooms', 'Open and manage your workspaces'],
  ['Privacy policy', '/privacy', 'Data, cookies and optional analytics'],
]
const colors = { '/how-it-works': '#854127', '/': '#29395d', '/login': '#d75231', '/dashboard': '#e6b339', '/my-rooms': '#0c665b', '/privacy': '#a8b9da' }

export default function Help() {
  const [params, setParams] = useSearchParams()
  const query = params.get('q') || ''
  const matches = item => item.join(' ').toLowerCase().includes(query.trim().toLowerCase())
  const results = pages.filter(matches)
  const answers = questions.filter(matches)
  usePageMeta()
  const total = results.length + answers.length

  return (
    <div className="entry">
      <EntryHeader>
        <Link className="entry-guide" to="/">Home</Link>
      </EntryHeader>
      <main className="help-page" data-main-content tabIndex={-1}>
        <div className="help-search">
          <h1>Help and site search</h1>
          <label htmlFor="site-query" className="sr-only">Search pages and questions</label>
          <div className="help-field">
            <FiSearch aria-hidden="true" />
            <input id="site-query" type="search" value={query} placeholder="Search pages and FAQs"
              onChange={event => setParams(event.target.value ? { q: event.target.value } : {}, { replace: true })} />
          </div>
          <p role="status">{!query.trim() ? 'Try “invitation” or “password”' : total
            ? total + (total === 1 ? ' result' : ' results')
            : 'No results. Try a page name or a shorter phrase.'}</p>
        </div>
        {total > 0 && <div className="help-results">
          {results.length > 0 && <section>
            <h2>Site pages</h2>
            <ul>{results.map(([label, url, detail]) =>
              <li key={url} style={{ '--spine': colors[url] }}>
                <Link to={url}>
                  <span>{label}<small>{detail}</small></span>
                  <FiArrowRight aria-hidden="true" />
                </Link>
              </li>)}</ul>
          </section>}
          {answers.length > 0 && <section>
            <h2>Frequently asked questions</h2>
            {answers.map(([q, a]) =>
              <details key={q}>
                <summary>{q}<FiPlus aria-hidden="true" /></summary>
                <p>{a}</p>
              </details>)}
          </section>}
        </div>}
        <div className="help-contact">
          <a className="support-link" href="https://github.com/codertoji-spec/CodeCollab/issues">
            Contact the project on GitHub <FiArrowUpRight aria-hidden="true" />
          </a>
          <small>Updated <time dateTime="2026-12-21">21 December 2026</time></small>
        </div>
      </main>
      <footer>
        <span>CodeCollab</span>
        <Link to="/">Home</Link>
        <Link to="/privacy">Privacy policy</Link>
      </footer>
    </div>
  )
}
