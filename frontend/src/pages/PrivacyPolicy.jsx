import { Link } from 'react-router-dom'
import EntryHeader from '../components/EntryHeader'
import usePageMeta from '../hooks/usePageMeta'
import './PrivacyPolicy.css'

const topics = {
  'overview': '1. Overview',
  'accounts': '2. Accounts and connections',
  'rooms': '3. Rooms and version history',
  'chat': '4. Live chat and attachments',
  'running-code': '5. Running code',
  'storage': '6. Browser storage and optional analytics',
  'providers': '7. Service providers',
  'choices': '8. Your choices and privacy requests',
}

function PolicySection({ id, children }) {
  return (
    <section id={id} tabIndex={-1}>
      <h2>{topics[id]}</h2>
      {children}
    </section>
  )
}

export default function PrivacyPolicy({ openCookiePreferences }) {
  usePageMeta()

  return (
    <div className="entry privacy">
      <EntryHeader>
        <Link className="entry-guide" to="/">Home</Link>
        <Link className="entry-guide" to="/help">Help</Link>
      </EntryHeader>
      <main data-main-content tabIndex={-1}>
        <div className="policy-title">
          <h1>Privacy Policy</h1>
          <p>
            <span>Effective <time dateTime="2026-10-17">17 October 2026</time></span>
            <span>Last updated <time dateTime="2026-12-11">11 December 2026</time></span>
          </p>
        </div>
        <div className="policy-layout">
          <nav aria-label="Policy contents">
            <h2>On this page</h2>
            {Object.entries(topics).map(([id, title]) => (
              <a key={id} href={'#' + id}>{title}</a>
            ))}
            <select aria-label="Jump to a policy section" value="" onChange={event => {
              const section = document.getElementById(event.target.value)
              if (!section) return
              window.location.hash = section.id
              section.focus({ preventScroll: true })
              section.scrollIntoView()
            }}>
              <option value="" disabled>Jump to a section</option>
              {Object.entries(topics).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
            </select>
          </nav>
          <article>
            <PolicySection id="overview">
              <p>
                CodeCollab provides browser-based rooms for writing, reviewing and running code together. This policy explains what we process to operate the service, what other room members can see, and what stays in your browser.
              </p>
            </PolicySection>

            <PolicySection id="accounts">
              <p>
                <strong>Account Information.</strong> We store your username, email address and account details such as your verification status. If you register with a password, we store a password hash and use a time-limited code to verify your email. If you request a password reset, we send a single-use link. If you sign in with Google, we receive your verified email address, Google account ID, display name and profile photo URL when available.
              </p>
              <p>
                CodeCollab and its hosting providers process technical information such as your IP address, browser information, request details and connection identifiers to deliver the app, maintain live connections, diagnose errors and prevent abuse.
              </p>
            </PolicySection>

            <PolicySection id="rooms">
              <p>
                We store room names, languages, owners, memberships, roles, invite codes, current code and saved snapshots. People with room access can see its current code, previous snapshots, and live activity such as usernames, cursors and typing indicators. Share room invites only with people you want to give access.
              </p>
              <p>
                Version History shows saved code alongside the current room code. Snapshots can include a timestamp, label and the username of the person who saved them. We create automatic snapshots during active sessions and at events such as language changes and the last participant leaving. When history is pruned, the most recent 100 snapshots per room are kept. Editors can restore a snapshot, which replaces the current code for everyone after confirmation.
              </p>
              <p>
                We encrypt saved room code and snapshots in the database. Our servers process readable code and chat as needed to sync the room, relay messages and run code. Room owners can delete a room and its snapshots from CodeCollab. Other participants may still have browser-cached chat images, downloaded files or copies they saved themselves.
              </p>
            </PolicySection>

            <PolicySection id="chat">
              <p>
                Our chat service processes and relays messages, code links and attachment files to connected room members along with the sender’s username and a timestamp. Code links point to a location in the shared editor. CodeCollab keeps no server-side chat or attachment history.
              </p>
              <p>
                Your browser can keep a local copy of an image you send or receive, along with details such as its filename, sender and timestamp. When you reopen the room in the same browser profile and account, a cached image can still appear. If only its details remain, you’ll see an attachment icon and filename. Previous images travel only to connected participants and do not sync across devices. Clearing CodeCollab site data removes the cached copies and details from that browser. Other participants can keep their own copies.
              </p>
            </PolicySection>

            <PolicySection id="running-code">
              <p>
                When you run code, we send the submitted source, selected language and any console input to the runner. Depending on the run, this is CodeCollab’s Web Runner hosted on Render or the JDoodle execution API. The Web Runner uses temporary files and attempts to remove them after execution.
              </p>
              <p>
                Your typed input appears in your own live console. Completed output and errors can be shared with others in the room, including any input the program prints. CodeCollab keeps no separate run history in the room.
              </p>
            </PolicySection>

            <PolicySection id="storage">
              <p>
                We use your browser’s local storage for your sign-in token, theme, analytics preference and details of cached chat images. Image files use IndexedDB, a local browser database. A session cookie may also be used for Google sign-in.
              </p>
              <p>
                <a href="https://vercel.com/docs/analytics/privacy-policy">Vercel Web Analytics</a> measures visits to Home, Help and Privacy only after you choose Allow analytics. The app can include selected campaign tags from those page URLs. Workspace, dashboard and sign-in pages are excluded from these analytics. Your choice applies to this browser and you can change it here.
              </p>
              <button type="button" onClick={openCookiePreferences}>Cookie preferences</button>
            </PolicySection>

            <PolicySection id="providers">
              <ul className="list-disc pl-5 space-y-2">
                <li>Vercel hosts the website. <a href="https://vercel.com/legal/privacy-notice">Vercel privacy notice</a></li>
                <li>Render hosts the backend and Web Runner. <a href="https://render.com/privacy">Render privacy policy</a></li>
                <li>Supabase hosts the PostgreSQL database for account and room records. <a href="https://supabase.com/privacy">Supabase privacy policy</a></li>
                <li>Google provides optional sign-in and serves fonts and Google profile photos. <a href="https://policies.google.com/privacy">Google privacy policy</a></li>
                <li>Brevo delivers email verification codes and password reset links. <a href="https://www.brevo.com/legal/privacypolicy/">Brevo privacy policy</a></li>
                <li>JDoodle processes code runs that use its API. <a href="https://www.jdoodle.com/privacy">JDoodle privacy policy</a></li>
              </ul>
            </PolicySection>

            <PolicySection id="choices">
              <p>
                Room owners can delete their rooms from the dashboard. You can clear site data in your browser to remove cached chat images and stored preferences from that device. Clearing site data also signs you out in that browser.
              </p>
              <p>
                Depending on applicable law, you may have rights to access, correct or delete your personal information. For a privacy question or request, ask the project maintainer for a private way to follow up. Keep personal information, room invites and private code out of public issues.{' '}
                <a href="https://github.com/codertoji-spec/CodeCollab/issues">Contact the project on GitHub</a>
              </p>
            </PolicySection>
          </article>
        </div>
      </main>
      <footer>
        <span>© 2026 CodeCollab. All rights reserved.</span>
        <Link to="/">Home</Link>
        <Link to="/help">Help</Link>
      </footer>
    </div>
  )
}
