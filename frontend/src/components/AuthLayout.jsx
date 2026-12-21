import { Link } from 'react-router-dom'
import EntryHeader from './EntryHeader'
import '../pages/Login.css'

export default function AuthLayout({ title, children }) {
  return (
    <div className="entry">
      <EntryHeader showAccount={false}>
        <Link className="entry-guide" to="/">Home</Link>
        <Link className="entry-login" to="/help">Help</Link>
      </EntryHeader>
      <main className="auth-page" data-main-content tabIndex={-1}>
        <div className="auth-books" aria-hidden="true">
          {['javascript', 'python', 'cpp'].map(language => (
            <span key={language}><svg><use href={`/language-marks.svg#${language}`} /></svg></span>
          ))}
        </div>
        <h1>{title}</h1>
        <div className="auth-panel">
          {children}
        </div>
      </main>
      <footer>
        <span>CodeCollab</span>
        <Link to="/">Back to Home</Link>
        <Link to="/privacy">Privacy Policy</Link>
      </footer>
    </div>
  )
}
