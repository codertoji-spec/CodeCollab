import { Link } from 'react-router-dom';
import usePageMeta from '../hooks/usePageMeta';
import { FiArrowLeft, FiShield } from 'react-icons/fi';

const policyLink = 'text-yellow-400 underline underline-offset-2 hover:text-yellow-300';

export default function PrivacyPolicy({ openCookiePreferences }) {
  usePageMeta({
    title: 'Privacy Policy',
    description: 'Learn how CodeCollab collects, uses, and protects your personal information and coding workspace data.',
    path: '/privacy'
  });

  return (
    <div className="min-h-screen flex flex-col bg-black text-slate-100 relative">
      {/* Top Header */}
      <header className="border-b border-white/10 bg-black/50 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 text-sm text-slate-400 hover:text-white transition-colors">
            <FiArrowLeft className="w-4 h-4" /> Back to Home
          </Link>
          <div className="flex items-center gap-2 text-white font-bold tracking-tight">
            <FiShield className="w-4 h-4 text-yellow-400" />
            <span>Code<span className="text-yellow-400">Collab</span> Privacy</span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main data-main-content tabIndex={-1} className="flex-1 max-w-4xl mx-auto px-6 py-12">
        <h1 className="text-4xl font-extrabold text-white mb-2">Privacy Policy</h1>
        <p className="text-sm text-slate-400 mb-8">Effective <time dateTime="2026-10-17">17 October 2026</time> · Last updated <time dateTime="2026-12-11">11 December 2026</time></p>

        <div className="space-y-8 text-slate-300 text-sm leading-relaxed">
          <section className="bg-white/[0.02] border border-white/5 rounded-2xl p-6">
            <h2 className="text-xl font-bold text-white mb-3">1. Overview</h2>
            <p>
              CodeCollab provides browser-based rooms for writing, reviewing and running code together. This policy explains what we process to operate the service, what other room members can see, and what stays in your browser.
            </p>
          </section>

          <section className="bg-white/[0.02] border border-white/5 rounded-2xl p-6">
            <h2 className="text-xl font-bold text-white mb-3">2. Accounts and connections</h2>
            <p className="mb-3">
              <strong className="text-white">Account Information.</strong> We store your username, email address and account details such as your verification status. If you register with a password, we store a password hash and use a time-limited code to verify your email. If you request a password reset, we send a single-use link. If you sign in with Google, we receive your verified email address, Google account ID, display name and profile photo URL when available.
            </p>
            <p>
              CodeCollab and its hosting providers process technical information such as your IP address, browser information, request details and connection identifiers to deliver the app, maintain live connections, diagnose errors and prevent abuse.
            </p>
          </section>

          <section className="bg-white/[0.02] border border-white/5 rounded-2xl p-6">
            <h2 className="text-xl font-bold text-white mb-3">3. Rooms and version history</h2>
            <p className="mb-3">
              We store room names, languages, owners, memberships, roles, invite codes, current code and saved snapshots. People with room access can see its current code, previous snapshots, and live activity such as usernames, cursors and typing indicators. Share room invites only with people you want to give access.
            </p>
            <p className="mb-3">
              Version History shows saved code alongside the current room code. Snapshots can include a timestamp, label and the username of the person who saved them. We create automatic snapshots during active sessions and at events such as language changes and the last participant leaving. When history is pruned, the most recent 100 snapshots per room are kept. Editors can restore a snapshot, which replaces the current code for everyone after confirmation.
            </p>
            <p>
              We encrypt saved room code and snapshots in the database. Our servers process readable code and chat as needed to sync the room, relay messages and run code. Room owners can delete a room and its snapshots from CodeCollab. Other participants may still have browser-cached chat images, downloaded files or copies they saved themselves.
            </p>
          </section>

          <section className="bg-white/[0.02] border border-white/5 rounded-2xl p-6">
            <h2 className="text-xl font-bold text-white mb-3">4. Live chat and attachments</h2>
            <p className="mb-3">
              Our chat service processes and relays messages, code links and attachment files to connected room members along with the sender’s username and a timestamp. Code links point to a location in the shared editor. CodeCollab keeps no server-side chat or attachment history.
            </p>
            <p>
              Your browser can keep a local copy of an image you send or receive, along with details such as its filename, sender and timestamp. When you reopen the room in the same browser profile and account, a cached image can still appear. If only its details remain, you’ll see an attachment icon and filename. Previous images travel only to connected participants and do not sync across devices. Clearing CodeCollab site data removes the cached copies and details from that browser. Other participants can keep their own copies.
            </p>
          </section>

          <section className="bg-white/[0.02] border border-white/5 rounded-2xl p-6">
            <h2 className="text-xl font-bold text-white mb-3">5. Running code</h2>
            <p className="mb-3">
              When you run code, we send the submitted source, selected language and any console input to the runner. Depending on the run, this is CodeCollab’s Web Runner hosted on Render or the JDoodle execution API. The Web Runner uses temporary files and attempts to remove them after execution.
            </p>
            <p>
              Your typed input appears in your own live console. Completed output and errors can be shared with others in the room, including any input the program prints. CodeCollab keeps no separate run history in the room.
            </p>
          </section>

          <section className="bg-white/[0.02] border border-white/5 rounded-2xl p-6">
            <h2 className="text-xl font-bold text-white mb-3">6. Browser storage and optional analytics</h2>
            <p className="mb-3">
              We use your browser’s local storage for your sign-in token, theme, analytics preference and details of cached chat images. Image files use IndexedDB, a local browser database. A session cookie may also be used for Google sign-in.
            </p>
            <p className="mb-3">
              <a className={policyLink} href="https://vercel.com/docs/analytics/privacy-policy">Vercel Web Analytics</a> measures visits to Home, Help and Privacy only after you choose Allow analytics. The app can include selected campaign tags from those page URLs. Workspace, dashboard and sign-in pages are excluded from these analytics. Your choice applies to this browser and you can change it here.
            </p>
            <button type="button" onClick={openCookiePreferences} className={`${policyLink} font-semibold`}>Cookie preferences</button>
          </section>

          <section className="bg-white/[0.02] border border-white/5 rounded-2xl p-6">
            <h2 className="text-xl font-bold text-white mb-3">7. Service providers</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>Vercel hosts the website. <a className={policyLink} href="https://vercel.com/legal/privacy-notice">Vercel privacy notice</a></li>
              <li>Render hosts the backend and Web Runner. <a className={policyLink} href="https://render.com/privacy">Render privacy policy</a></li>
              <li>Supabase hosts the PostgreSQL database for account and room records. <a className={policyLink} href="https://supabase.com/privacy">Supabase privacy policy</a></li>
              <li>Google provides optional sign-in and serves fonts and Google profile photos. <a className={policyLink} href="https://policies.google.com/privacy">Google privacy policy</a></li>
              <li>Brevo delivers email verification codes and password reset links. <a className={policyLink} href="https://www.brevo.com/legal/privacypolicy/">Brevo privacy policy</a></li>
              <li>JDoodle processes code runs that use its API. <a className={policyLink} href="https://www.jdoodle.com/privacy">JDoodle privacy policy</a></li>
            </ul>
          </section>

          <section className="bg-white/[0.02] border border-white/5 rounded-2xl p-6">
            <h2 className="text-xl font-bold text-white mb-3">8. Your choices and privacy requests</h2>
            <p className="mb-3">
              Room owners can delete their rooms from the dashboard. You can clear site data in your browser to remove cached chat images and stored preferences from that device. Clearing site data also signs you out in that browser.
            </p>
            <p>
              Depending on applicable law, you may have rights to access, correct or delete your personal information. For a privacy question or request, ask the project maintainer for a private way to follow up. Keep personal information, room invites and private code out of public issues.{' '}
              <a className={policyLink} href="https://github.com/codertoji-spec/CodeCollab/issues">Contact the project on GitHub</a>
            </p>
          </section>
        </div>
      </main>

      <footer className="border-t border-white/10 py-6 text-center text-xs text-slate-500">
        © 2026 CodeCollab. All rights reserved.
      </footer>
    </div>
  );
}
