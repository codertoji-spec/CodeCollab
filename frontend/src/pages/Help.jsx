import { Link, useSearchParams } from 'react-router-dom'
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
  ['Sign in', '/login', 'Register or recover your account'],
  ['Dashboard', '/dashboard', 'Create or join a workspace'],
  ['My Rooms', '/my-rooms', 'Open and manage your workspaces'],
  ['Privacy policy', '/privacy', 'Data, cookies and optional analytics'],
]
export default function Help() {
  const [params, setParams] = useSearchParams()
  const query = params.get('q') || ''
  const matches = item => item.join(' ').toLowerCase().includes(query.trim().toLowerCase())
  const results = pages.filter(matches)
  const answers = questions.filter(matches)
  usePageMeta()
  return <section className="help-page">
    <h1>Help and site search</h1>
    <label htmlFor="site-query">Search pages and questions</label>
    <input id="site-query" type="search" value={query} placeholder="Try “invitation” or “password”"
      onChange={e => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })} />
    <p role="status">{query.trim() && (results.length + answers.length ? `${results.length + answers.length} results` : 'No results. Try a page name or a shorter phrase.')}</p>
    {results.length > 0 && <section><h2>Site pages</h2><ul>{results.map(([label, url, detail]) =>
      <li key={url}><Link to={url}>{label}</Link><span>{detail}</span></li>)}</ul></section>}
    {answers.length > 0 && <section><h2>Frequently asked questions</h2>{answers.map(([q, a]) =>
      <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</section>}
    <a className="support-link" href="https://github.com/codertoji-spec/CodeCollab/issues">Contact the project on GitHub ↗</a>
    <p><small>Updated <time dateTime="2026-12-21">21 December 2026</time></small></p>
  </section>
}
