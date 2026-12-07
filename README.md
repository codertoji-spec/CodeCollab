<div align="center">

<img src="frontend/public/favicon.svg" alt="CodeCollab icon" width="112" height="112" />

<h1>CodeCollab</h1>

<p>
  <b>Real-time collaborative code editor &amp; cloud compiler — right in the browser.</b><br />
  Edit simultaneously with live multi-cursors, chat, inspect version snapshots, and run 60+ languages<br />
  powered by Yjs CRDTs, Monaco Editor, Socket.io, PostgreSQL, and multi-account execution failover.
</p>

<p>
  <a href="https://github.com/codertoji-spec/CodeCollab/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/codertoji-spec/CodeCollab?style=flat-square&logo=github" /></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-f4c430?style=flat-square" /></a>
  <img alt="React 18" src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black" />
  <img alt="Node.js & Express" src="https://img.shields.io/badge/Node.js-Express-339933?style=flat-square&logo=nodedotjs&logoColor=white" />
  <img alt="Yjs CRDT" src="https://img.shields.io/badge/Sync-Yjs%20CRDT-7C3AED?style=flat-square" />
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-Supabase-4169E1?style=flat-square&logo=postgresql&logoColor=white" />
  <img alt="Socket.io" src="https://img.shields.io/badge/Realtime-Socket.io-010101?style=flat-square&logo=socketdotio&logoColor=white" />
</p>

<p>
  <a href="https://code-collab-woad.vercel.app"><img alt="Open Live Demo" src="https://img.shields.io/badge/Open%20Live%20Demo-7C3AED?style=for-the-badge&logo=vercel&logoColor=white" height="40" /></a>
  <a href="https://codecollab-gcgs.onrender.com/api/health"><img alt="Backend Health" src="https://img.shields.io/badge/Backend%20API-46E3B7?style=for-the-badge&logo=render&logoColor=black" height="40" /></a>
</p>

<p>
  <a href="#features">Features</a> ·
  <a href="#supported-languages">Supported Languages</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#api--socket-events">API &amp; Sockets</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#testing">Testing</a> ·
  <a href="#faq">FAQ</a>
</p>

</div>

---

<table>
  <tr>
    <td width="25%" valign="top">
      <h3>⚡ Conflict-Free CRDT</h3>
      Edits sync as binary <code>Uint8Array</code> Yjs frames over Socket.io, debounced to PostgreSQL every 5s and flushed on shutdown.
    </td>
    <td width="25%" valign="top">
      <h3>🚀 60+ Languages</h3>
      Run code across Popular, Scripting, Functional, Systems, and SQL targets with automated 8-account JDoodle failover.
    </td>
    <td width="25%" valign="top">
      <h3>🔐 Role-Based Rooms</h3>
      Separate 6-character <code>room_code</code> (Editor) and <code>view_code</code> (read-only Viewer) enforced server-side on every request and socket event.
    </td>
    <td width="25%" valign="top">
      <h3>🕒 History &amp; Live Chat</h3>
      Remote cursor labels, color-coded presence avatars, in-room chat with typing indicators, and up to 100 snapshots per room.
    </td>
  </tr>
</table>

> [!NOTE]
> **VS Code + Google Docs + Online Compiler.** CodeCollab is deployed on **Vercel** (frontend), **Render** (backend), and **Supabase** (PostgreSQL). Try the live app at **[code-collab-woad.vercel.app](https://code-collab-woad.vercel.app)**.

---

<a id="features"></a>

## Everything in the Box

<table>
  <tr>
    <td width="33%" valign="top">
      <h4>✏️ Real-Time Editing &amp; Cursors</h4>
      Monaco Editor bound directly to Yjs via <code>y-monaco</code>. Remote selections and labeled cursors render with dynamic per-socket colors without mutating the document buffer, plus synchronized language switching across peers.
    </td>
    <td width="33%" valign="top">
      <h4>⚙️ Resilient Execution Pool</h4>
      Routes execution through up to 8 configurable JDoodle API accounts. Quota exhaustion or <code>429</code> responses trigger a 5-minute cooldown and automatic failover to the next available account, with custom <code>stdin</code> support.
    </td>
    <td width="33%" valign="top">
      <h4>🛡️ Auth &amp; Onboarding</h4>
      Email/password registration with 6-digit OTP verification and single-use password reset tokens sent over Brevo HTTP API (bypassing cloud SMTP blocks), plus Google OAuth with a dedicated <code>/setup-username</code> flow.
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <h4>🗂️ Workspaces &amp; Version History</h4>
      Manage workspaces from <b>Dashboard</b> and <b>My Rooms</b> (create, join, share codes, rename, delete). Snapshots are captured manually, every 10 minutes while active, before language switches, and on last-user exit (capped at 100 per room).
    </td>
    <td width="33%" valign="top">
      <h4>🔒 Production Hardened</h4>
      Strict CSP, HSTS, <code>X-Frame-Options: DENY</code>, <code>HttpOnly</code>/<code>SameSite</code> session cookies, <code>512kb</code> JSON limits, sliding-window Socket.io rate limits, and server-verified JWT payloads on every socket handshake.
    </td>
    <td width="33%" valign="top">
      <h4>⚡ Performance &amp; Accessibility</h4>
      Rollup <code>manualChunks</code> split Monaco, Three.js/OGL, Yjs, Socket.io, and React—cutting the main bundle from <b>3.89 MB</b> to <b>~450 kB</b> (~150 kB gzip)—alongside <code>usePageMeta</code> SEO, <code>:focus-visible</code> rings, and reduced-motion support.
    </td>
  </tr>
</table>

<br />

<a id="supported-languages"></a>

## Supported Languages (60+)

Languages are grouped by category inside the room editor selector and mapped in [`backend/src/services/executionService.js`](backend/src/services/executionService.js) and [`frontend/src/utils/languages.js`](frontend/src/utils/languages.js):

| Category | Languages |
|----------|-----------|
| **Popular** | JavaScript, Python 3, Java, C++, C, TypeScript, C#, Go, Rust, Kotlin, Swift, Ruby, PHP, Dart |
| **Scripting** | Bash, Perl, Lua, R, CoffeeScript, Tcl, Octave |
| **Functional** | Haskell, Scala, Elixir, Erlang, Clojure, F#, OCaml, Racket, Scheme, Lisp, SML |
| **Systems** | Assembly (NASM), Objective-C, D, Nim, Zig, Ada, Fortran, Pascal, COBOL |
| **JVM & .NET** | Groovy, VB.NET |
| **Academic & Esoteric** | Prolog, Julia, Crystal, Smalltalk, Factor, Icon, Pike, LOLCODE, Brainfuck, SpiderMonkey |
| **Database** | SQL |

---

<a id="architecture"></a>

## Architecture

```mermaid
flowchart LR
    FE["Frontend<br/>React 18 + Monaco + Yjs<br/>(Vercel)"]
    BE["Backend<br/>Express + Socket.io<br/>(Render)"]
    YJS["YjsManager<br/>In-Memory Y.Doc / Room"]
    PG["PostgreSQL<br/>Users, Rooms, Snapshots<br/>(Supabase)"]
    JD["JDoodle API<br/>8-Account Failover Pool"]

    FE -- "HTTP REST (Auth, Rooms, Snapshots)" --> BE
    FE <-- "WebSocket (Binary CRDT, Cursors, Chat)" --> BE
    BE <--> YJS
    YJS -- "Debounced 5s + Shutdown Flush" --> PG
    BE -- "Queries & Version History" --> PG
    BE -- "POST /v1/execute" --> JD
```

### How Real-Time Sync & Security Work

- **Singleton `Y.Doc` lifecycle ([`yjsManager.js`](backend/src/services/yjsManager.js)):** Maintains one active `Y.Doc` per room in memory, deduplicating concurrent DB hydrations with an in-flight promise map so simultaneous joins never overwrite each other.
- **Persistence & shutdown safety:** Document updates debounce writes to `rooms.yjs_state` (`BYTEA`) 5 seconds after the last edit, persist immediately when a user disconnects/leaves, and flush all dirty rooms on `SIGTERM` / `SIGINT`.
- **Zero-trust socket middleware ([`index.js`](backend/src/index.js)):** Verifies the JWT during the Socket.io handshake (`socket.handshake.auth.token`), resolves the user from PostgreSQL, and enforces `room_participants.role` (`editor` vs `viewer`) server-side on `yjs-update`, `language-change`, and `execution-result`.

---

<a id="api--socket-events"></a>

## API & Socket Events

<details>
<summary><strong>REST API Endpoints (<code>/api</code>)</strong></summary>

| Area | Method & Path | Auth / Role | Description |
|------|---------------|-------------|-------------|
| **Health** | `GET /api/health` | Public | Verifies server and PostgreSQL connection |
| **Auth** | `POST /api/auth/register` | Public | Create account and send 6-digit OTP via Brevo |
| **Auth** | `POST /api/auth/verify-otp` · `POST /api/auth/resend-otp` | Public | Verify email OTP or resend verification code |
| **Auth** | `POST /api/auth/login` | Public | Email/password sign-in returning JWT |
| **Auth** | `GET /api/auth/google` · `GET /api/auth/google/callback` | Public | Google OAuth 2.0 flow |
| **Auth** | `POST /api/auth/set-username` · `GET /api/auth/me` | JWT | Complete OAuth onboarding and fetch current user |
| **Auth** | `POST /api/auth/forgot-password` · `POST /api/auth/reset-password` | Public | Request/complete single-use JWT password reset |
| **Rooms** | `POST /api/rooms/create` · `POST /api/rooms/join` | JWT | Create room or join as `editor`/`viewer` via code |
| **Rooms** | `GET /api/rooms/list` | JWT | List workspaces created by the user |
| **Rooms** | `PATCH /api/rooms/:roomId` · `DELETE /api/rooms/:roomId` | JWT | Rename or delete a workspace |
| **Snapshots** | `POST /api/rooms/snapshot` | JWT + Editor | Save a labeled snapshot (max 100 per room) |
| **Snapshots** | `GET /api/rooms/:roomId/snapshots` | JWT + Participant | Retrieve room snapshot history |
| **Execution** | `POST /api/execute/run` | JWT | Execute code with optional `stdin` via JDoodle pool |

</details>

<details>
<summary><strong>Socket.io Real-Time Events</strong></summary>

| Event | Direction | Description |
|-------|-----------|-------------|
| `join-room` | Client → Server | Authenticate membership and join room channel |
| `room-state` | Server → Client | Initial language, verified role, and active user roster |
| `yjs-init` | Server → Client | Full Yjs CRDT state vector (`Buffer`) on join |
| `yjs-update` | Bidirectional | Binary Yjs CRDT patch (`editor` role enforced server-side) |
| `users-update` · `user-joined` · `user-left` | Server → Client | Live participant roster and presence notifications |
| `language-change` / `language-update` | Bidirectional | Synchronized language switch with automatic pre-switch snapshot |
| `cursor-move` / `cursor-update` / `cursor-remove` | Bidirectional | Remote cursor coordinates and text selection highlights |
| `chat-message` | Bidirectional | Sanitized in-room chat messages (max 500 chars) |
| `typing` / `typing-update` | Bidirectional | Real-time typing indicators |
| `execution-result` | Bidirectional | Broadcasts execution stdout, errors, and exit code to room |

</details>

<details>
<summary><strong>Production Audit & Hardening (20-Point Checklist)</strong></summary>

1. **Canonical URLs:** Dynamic canonical tag injection via `usePageMeta` across routes.
2. **Open Graph & Social Cards:** Full OG tags, Twitter Summary Cards, and 1200×630 SVG card ([`og-image.svg`](frontend/public/og-image.svg)).
3. **Security Headers:** CSP, HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, and `Permissions-Policy` across Vercel (`vercel.json`) and Express (`index.js`).
4. **Crawler Directives:** `robots.txt` indexes public routes (`/`, `/login`, `/privacy`) while blocking private routes (`/room/*`, `/dashboard`, `/setup-username`).
5. **Sitemap:** Valid [`sitemap.xml`](frontend/public/sitemap.xml) for indexable public routes.
6. **Dynamic Titles:** Route-aware document titles (`<Page> — CodeCollab`), including live room and role names.
7. **Meta Descriptions:** Unique descriptions on public routes with `noindex, nofollow` on private pages.
8. **Accessible Media:** Explicit `alt` attributes on avatars/informative media and decorative handling on canvases.
9. **Navigation Graph:** Clean back-navigation to `/dashboard` and fixed route guards.
10. **Custom 404s:** Branded [`NotFound.jsx`](frontend/src/pages/NotFound.jsx) page and standardized JSON 404 API responses.
11. **Privacy Policy:** Dedicated `/privacy` page documenting OAuth, Brevo, Supabase, JDoodle, Vercel, and Render data practices.
12. **Cookie Hardening:** HSTS (`max-age=63072000`) and `HttpOnly`, `Secure` (production), `SameSite` session cookies.
13. **Secret Isolation:** Strict `.gitignore` isolation for `.env` files and no server secrets in Vite bundles.
14. **Mobile Responsiveness:** Verified flex/grid layouts across mobile, tablet, and desktop viewports.
15. **Bundle Splitting:** Rollup `manualChunks` isolating Monaco, Three.js/OGL, Yjs, Socket.io, and React.
16. **Semantic Forms:** `<label htmlFor>` associations, HTML5 validation, `autocomplete`, and length bounds.
17. **Form Feedback:** Double-submit guards (`isSubmitting`) and `aria-live="polite"` status announcements.
18. **Clear CTAs:** High-contrast primary actions with keyboard focus rings.
19. **Accessibility (a11y):** `:focus-visible` styling, `prefers-reduced-motion` support, semantic buttons, and `aria-label` attributes.
20. **Backend Reliability:** `512kb` JSON limits, global error middleware, and graceful `SIGTERM`/`SIGINT` Yjs DB flushes.

</details>

---

<a id="quick-start"></a>

## Quick Start

### Option 1: Docker Compose

Run PostgreSQL (auto-initialized from [`schema.sql`](backend/src/config/schema.sql)), the Express/Socket.io backend, and the Vite frontend together:

```bash
git clone https://github.com/codertoji-spec/CodeCollab.git
cd CodeCollab
docker compose up --build
```

Update the placeholder credentials (`GOOGLE_CLIENT_ID`, `JDOODLE_CLIENT_ID`, etc.) in [`docker-compose.yml`](docker-compose.yml) before starting if you need OAuth or code execution.

### Option 2: Local Node.js Development

**1. Backend**
```bash
cd backend
cp .env.example .env   # Fill in DATABASE_URL, JWT_SECRET, and JDoodle/Brevo keys
npm install
npm run dev
```

**2. Frontend**
```bash
cd frontend
cp .env.example .env   # Defaults to http://localhost:5000
npm install
npm run dev
```

<details>
<summary><strong>Environment Variables Reference</strong></summary>

**Backend (`backend/.env`):**
```env
PORT=5000
DATABASE_URL=postgresql://user:password@localhost:5432/codecollab
JWT_SECRET=your_jwt_secret
SESSION_SECRET=your_session_secret
CLIENT_URL=http://localhost:5173
SERVER_URL=http://localhost:5000

# Optional — Google OAuth & Brevo transactional emails
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
BREVO_API_KEY=...
EMAIL_USER=codecollab.noreply@gmail.com

# Code Execution — JDoodle multi-account failover (1..8)
JDOODLE_CLIENT_ID_1=...
JDOODLE_CLIENT_SECRET_1=...
EXEC_TIMEOUT_MS=15000
```

**Frontend (`frontend/.env`):**
```env
VITE_API_URL=http://localhost:5000/api
VITE_SOCKET_URL=http://localhost:5000
```

</details>

---

## Project Structure

```text
CodeCollab/
├── backend/
│   ├── sandbox/                     # Scoped future self-hosted Docker execution images (unused)
│   └── src/
│       ├── index.js                 # Express app, security headers, Socket.io, graceful shutdown
│       ├── config/                  # PostgreSQL pool, schema.sql, Passport, env validation
│       ├── controllers/             # authController, roomController, executeController
│       ├── middleware/              # JWT auth & server-side roomAccess role enforcement
│       ├── routes/                  # /api/auth, /api/rooms, /api/execute
│       ├── services/                # yjsManager (CRDT), executionService (JDoodle), langConfig
│       └── __tests__/               # Jest regression & unit test suites
├── frontend/
│   ├── public/                      # favicon.svg, og-image.svg, robots.txt, sitemap.xml
│   └── src/
│       ├── pages/                   # Landing, Dashboard, MyRooms, Room, Login, SetupUsername, ResetPassword, PrivacyPolicy, NotFound
│       ├── components/              # VersionHistory, WebGL/Canvas visuals (GradientWaves, ParticleText, LiquidEther, etc.)
│       ├── context/AuthContext.jsx  # JWT persistence & auth state
│       ├── hooks/                   # usePageMeta, useSocket
│       └── utils/                   # Language configs, icons, formatters
├── docker-compose.yml
└── README.md
```

---

<a id="testing"></a>

## Testing

Backend unit and security regression tests run with Jest (database and external APIs mocked):

```bash
cd backend && npm test
```

| Suite | Coverage |
|-------|----------|
| [`auth.test.js`](backend/src/__tests__/auth.test.js) | JWT verification, token caching/invalidation, and unauthorized rejections |
| [`executionService.test.js`](backend/src/__tests__/executionService.test.js) | JDoodle multi-account failover, quota cooldowns, timeouts, and error parsing |
| [`roomRename.test.js`](backend/src/__tests__/roomRename.test.js) | Room rename validation, permissions, and persistence |
| [`socketSecurity.test.js`](backend/src/__tests__/socketSecurity.test.js) | WebSocket auth handshake, editor/viewer enforcement, and payload guards |
| [`yjsManager.test.js`](backend/src/__tests__/yjsManager.test.js) | CRDT hydration deduplication, concurrent updates, persistence, and cleanup |

---

<a id="faq"></a>

## FAQ

<details>
<summary><strong>How are Editor and Viewer permissions enforced?</strong></summary>

Each room creates two separate 6-character codes: `room_code` (grants `editor`) and `view_code` (grants `viewer`). Roles are persisted in `room_participants` and verified server-side via [`roomAccess.js`](backend/src/middleware/roomAccess.js) on REST endpoints and via `socket.verifiedUser` + `roomMeta` on Socket.io events—client-sent role strings are never trusted.

</details>

<details>
<summary><strong>What happens when a JDoodle API account hits its daily free-tier quota?</strong></summary>

[`executionService.js`](backend/src/services/executionService.js) rotates across up to 8 configured JDoodle accounts (`JDOODLE_CLIENT_ID_1..8`). When a quota or `429` error occurs, that account enters a 5-minute cooldown and the request retries seamlessly on the next available account. Script timeouts (e.g., waiting on missing `stdin`) abort immediately with a helpful prompt instead of locking the account.

</details>

<details>
<summary><strong>Why is there a <code>backend/sandbox/</code> directory?</strong></summary>

[`backend/sandbox/`](backend/sandbox/README.md) contains language-specific Dockerfiles (`Python`, `Node`, `C++`, `Java`, `Go`, `Rust`) prepared as a future self-hosted, resource-capped execution engine. It is not wired into the live request path yet—all execution currently goes through JDoodle.

</details>

<details>
<summary><strong>Why does email delivery use Brevo's HTTP API instead of SMTP?</strong></summary>

Cloud hosts like Render frequently block outbound SMTP ports (`25`, `465`, `587`). Using Brevo's REST endpoint (`api.brevo.com/v3/smtp/email`) ensures OTP verification and password-reset emails deliver reliably over HTTPS.

</details>

---

## Deployment

| Service | Platform | Live Endpoint |
|---------|----------|---------------|
| **Frontend** | Vercel | [code-collab-woad.vercel.app](https://code-collab-woad.vercel.app) |
| **Backend** | Render | [codecollab-gcgs.onrender.com](https://codecollab-gcgs.onrender.com/api/health) |
| **Database** | Supabase | Managed PostgreSQL (connection pooler) |

---

## Star History

<a href="https://www.star-history.com/#codertoji-spec/CodeCollab&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=codertoji-spec/CodeCollab&type=Date&theme=dark&legend=top-left" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=codertoji-spec/CodeCollab&type=Date&legend=top-left" />
    <img alt="CodeCollab Star History Chart" src="https://api.star-history.com/svg?repos=codertoji-spec/CodeCollab&type=Date&legend=top-left" />
  </picture>
</a>

---

## License

Released under the [MIT License](LICENSE). Copyright © 2026 Ritanshu.
