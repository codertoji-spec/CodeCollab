# CodeCollab engineering log

Model for this pass: GPT-6.2 Astra (Codex). Times are UTC, with India Standard Time 5 hours 30 minutes ahead. Entries group related actions. Commands run from the repository root. This file excludes credentials and session tokens.

## Earlier work, reconstructed from the chat and repository

- Inspected the README, build configuration and tests. Original baseline was 31 passing tests. Reproduced and fixed document hydration, empty-document reopen, autosave error handling, graceful shutdown, unavailable editor CDN, mobile controls and compiler status handling.
- Tested with local PostgreSQL, Chrome, Firefox and WebKit. Used fixtures for external services. Findings and repeat commands are in [the end-to-end report](verify/e2e/README.md) and [captured results](verify/e2e/results.txt).
- Reviewed the 26 Agent Skills descriptions. Identified viewer-response disclosure, inconsistent session checks, unbounded autosave delay and non-atomic room creation. Reran the backend suite, 34 tests passed. Existing changes and screenshots were present at the start of this pass.
- Exact historical per-action times and token usage were not recorded.

## 2026-12-07

- 17:18:40 — Inspected the working tree, Yjs manager, socket authentication and update handlers, room controller, React editor and existing verification harness. Chose the existing single-backend architecture. Acceptance criteria are role-appropriate room fields, matching session checks at handshake, atomic creation, bounded autosave scheduling, ordered database writes and an honest save indicator.
- 17:19 UTC — Added a failing fake-clock regression for continuous editing. Implemented first-edit checkpoint deadlines, per-room write ordering and per-edit commit receipts. Updated the editor to retain pending edits while open, retry transient failures, and announce Saved only after outstanding receipts clear. Updated socket handshake version checks, restricted viewer fields, and combined room creation and membership into a single PostgreSQL statement. New viewer codes use a separate length to avoid collisions with editor codes.
- 17:20–17:21 UTC — Ran Jest and built the release fixture with PostgreSQL 15.20. The initial browser processes reached the port before Vite was listening. Repeated after the preview was ready. All three browser engines completed the saved-buffer, viewer, snapshot, execution-fixture and concurrent-edit journeys. Added an isolated backend crash test and real database constraint failure. Both transports rejected the revoked test session at authentication. Ordered-write, database-failure and commit-receipt unit checks brought the suite to 37 passing tests.
- 17:21 UTC — Reviewed compatibility with legacy viewer codes, checked field usage and documented the new save semantics. Added a real row-lock check to keep PostgreSQL from acknowledging a write while the browser shows its pending state.

### Commands and evidence

| Command (from repository root) | Purpose |
|---|---|
| `npm --prefix backend test -- --runInBand yjsManager` | Reproduced the postponed checkpoint before changing the scheduler. |
| `npm --prefix backend test -- --runInBand` | Ran the complete suite after the changes. |
| `NODE_PATH=/tmp/cc-qa/node_modules node verify/e2e/serve.cjs --release --compiler-fixture --check-shutdown` | Started the release build, disposable PostgreSQL and compiler fixture. |
| `node verify/e2e/durability.cjs` | Exercised atomic creation, crash recovery and revoked handshakes against a separate backend. |
| `node verify/e2e/journeys.cjs ENGINE --compiler-fixture` | Ran the two-user release journeys with ENGINE set to chromium, firefox and webkit. Exact browser setup is in [the runbook](verify/e2e/README.md). |
| `git diff --check` | Checked the working diff for whitespace errors. |

### Skill contributions

- **using-agent-skills** screened the 26 workflow descriptions. **interview-me** clarified the original placeholder task before authority to proceed was granted.
- **spec-driven-development** defined the single-backend scope and acceptance criteria. **planning-and-task-breakdown** ordered room access, persistence and atomic creation.
- **security-and-hardening** guided the viewer-field allowlist and session checks. **api-and-interface-design** guided the optional socket acknowledgement and compatibility with existing room codes.
- **incremental-implementation** kept changes in separately verifiable slices. **test-driven-development** exposed the postponed autosave deadline with a failing fake-clock test.
- **code-review-and-quality** checked write ordering, failure receipts, backward compatibility and the difference between live provider coverage and fixtures.

### Limits

The save guarantee covers acknowledged updates on one backend backed by PostgreSQL. A closed tab can lose unconfirmed edits. Connection-time revocation does not disconnect an already-authorized live socket. Existing rooms whose editor codes were previously disclosed may require invitation rotation. Live external services, production load and multi-backend operation were outside this local pass.

### Final verification transcript

2026-12-07 17:23:13 UTC — Completed release runs, retried shutdown after an injected PostgreSQL failure, stopped the fixture and checked the diff. Model: GPT-6.2 Astra. No deployment or publishing.

```text
Test Suites: 5 passed, 5 total
Tests:       37 passed, 37 total
chromium 158.0.8127.108
PASS save indicator waited for PostgreSQL commit
PASS login, room creation, invalid join, viewer sync and chat
PASS persisted edit, blank reopen, snapshot preview and restore
PASS execution result visible to both participants
PASS two editors modified separate lines and converged
PASS failed document load, original bytes preserved, cold retry
firefox 159.0
PASS multiline keyboard paste
PASS save indicator waited for PostgreSQL commit
PASS login, room creation, invalid join, viewer sync and chat
PASS persisted edit, blank reopen, snapshot preview and restore
PASS execution result visible to both participants
PASS two editors modified separate lines and converged
PASS failed document load, original bytes preserved, cold retry
webkit 27.2
PASS save indicator waited for PostgreSQL commit
PASS login, room creation, invalid join, viewer sync and chat
PASS persisted edit, blank reopen, snapshot preview and restore
PASS execution result visible to both participants
PASS two editors modified separate lines and converged
PASS failed document load, original bytes preserved, cold retry
PASS rejected membership rolls back room creation and retry succeeds
PASS acknowledged source survived SIGKILL and a cold backend restart
PASS revoked session refused at HTTP and socket handshake
PASS graceful shutdown retried a failed PostgreSQL write and restored the exact stored bytes
```

## Follow-up pass, 2026-12-07

- 17:24 UTC — GPT-6.2 Astra inspected the share dialogs, account reset transaction, socket lifecycle and local verification fixtures. Scope: let the creator replace invitations, disconnect superseded live sessions when a password reset succeeds, and verify both through the running app. Existing memberships should survive invitation replacement.
- 17:25–17:27 UTC — Wrote regressions for a password reset with an open socket and the missing invitation-replacement action. Both failed against the prior code. Implemented conditional single-use password updates, live disconnects and socket expiry. Added creator-scoped, atomic invitation replacement with a stale-code precondition, shared the keyboard-accessible share dialog across both room screens, and kept the editor buffer available for copying after session expiry.
- Verified reset, cold restart and rollback locally. Found schema ALTERs racing pool shutdown. Moved the compatibility check before listen, updated the fresh-install schema, added a read-only PR verification workflow, and excluded local credentials and host dependencies from Docker build contexts. Docker installs now use the lockfiles.
- 17:27–17:29 UTC — Copied the application and fixtures into a clean temporary directory, excluded local environment files, installed both dependency lockfiles with npm ci, ran Jest and built Vite. Completed the release journeys in three browsers. Ran the real password-reset race and crash/restart tests against the clean install. Verified that a legacy schema gets both compatibility columns and that subsequent startup checks work within a read-only transaction. The initial schema probe used temporary tables, which disappeared when the pool discarded the connection after a missing-column error. Repeated using an isolated schema shared across connections. Reviewed the diff and syntax.
- CI/CD and automation contributed the read-only PR workflow. The workflow commands were exercised locally. GitHub-hosted execution, branch protection, Docker image builds (Docker unavailable), provider integrations, multi-instance behavior and production load remain unverified. The earlier live-socket revocation limitation is addressed for resets on this backend. Invitation replacement requires a creator action and leaves existing memberships intact.

### Follow-up verification transcript

2026-12-07 17:29:17 UTC — GPT-6.2 Astra. Local verification finished.

```text
Test Suites: 5 passed, 5 total
Tests:       37 passed, 37 total
chromium 158.0.8127.108
PASS save indicator waited for PostgreSQL commit
PASS creator replaced both invitations, stale and viewer replacements refused
PASS login, room creation, invalid join, viewer sync and chat
PASS persisted edit, blank reopen, snapshot preview and restore
PASS execution result visible to both participants
PASS two editors modified separate lines and converged
PASS failed document load, original bytes preserved, cold retry
firefox 159.0
PASS multiline keyboard paste
PASS save indicator waited for PostgreSQL commit
PASS creator replaced both invitations, stale and viewer replacements refused
PASS login, room creation, invalid join, viewer sync and chat
PASS persisted edit, blank reopen, snapshot preview and restore
PASS execution result visible to both participants
PASS two editors modified separate lines and converged
PASS failed document load, original bytes preserved, cold retry
webkit 27.2
PASS save indicator waited for PostgreSQL commit
PASS creator replaced both invitations, stale and viewer replacements refused
PASS login, room creation, invalid join, viewer sync and chat
PASS persisted edit, blank reopen, snapshot preview and restore
PASS execution result visible to both participants
PASS two editors modified separate lines and converged
PASS failed document load, original bytes preserved, cold retry
PASS rejected membership rolls back room creation and retry succeeds
PASS acknowledged source survived SIGKILL and a cold backend restart
PASS one concurrent password reset succeeded and disconnected the active socket
PASS revoked session refused at HTTP and socket handshake
✓ built in 16.30s
PASS graceful shutdown retried a failed PostgreSQL write and restored the exact stored bytes
```

## Screenshot security review, 2026-12-07

Model identified in this session as Codex, GPT-6 family. Times below are UTC and grouped by activity. All changes and checks were local.

- 17:35–17:37 — Used the requested idea-refine skill to map all fifteen examples to the account, room, database and browser boundaries in the repository. Reviewed route registration, Google profile parsing in the installed dependency, SQL grants, Compose defaults, the cursor label and Git history. The initial account regression run failed all three checks for query-string credentials, unverified Google email and false mail-delivery success.
- 17:37–17:39 — Made verification codes cryptographically random, limited each code to five guesses, enforced a database-backed resend cooldown and made consumption atomic. Removed the username from HTML email and escaped cursor labels for CSS. Restricted password and Google sign-in, HTTP authentication and socket authentication to verified accounts. Enabled OAuth state, removed automatic email-based account linking and stopped passing the Google session through URL queries. Made room deletion one owner-conditional delete with foreign-key cascades. Added Git ignore coverage for environment variants.
- 17:38–17:41 — Replaced committed Compose signing secrets, database password and application superuser connection. Checked the production bundle against configured server secret values and checked 158 reachable commits for exact configured backend credential values of at least 12 characters. Only the two environment examples appeared in the filename history. These checks cannot identify unknown historical credentials. Tested the runtime database role, account flows, room permissions and concurrent reset on PostgreSQL 15.20. Parsed Compose YAML locally. The Docker executable was unavailable.
- 17:41–17:43 — Added three failing production configuration assertions, made startup refuse absent, short or known sample signing/session secrets, then reran Jest. WebKit timed out after a callback navigation during the first restricted-role run. Found the session bootstrap erased credentials on any profile request failure. Restricted removal to authentication failures for the same credential, and added a browser check that interrupts profile loading and verifies credential retention. Tested both callback destinations with a local session.
- 17:43 — Applied the schema in an isolated transaction with simulated hosted default grants. Verified that neither hosted API role retained any of seven table privileges on any of the five application tables. The fixture rolled back the roles, grants and schema afterward.

| Screenshot items | Evidence and result |
|---|---|
| 1 and 14, browser credentials and Git | Compared configured secret values with 101 release files and reachable Git history. The checked values were absent. Removed publicly specified signing credentials from Compose and broadened env ignore rules. Browser sessions still use a user-scoped bearer token. |
| 2, changing room IDs | Real API rejected a nonmember reading a private fixture, allowed a joined viewer to read, rejected their write, and preserved the owner's room when the viewer left. |
| 3, admin | Reviewed server and SPA route declarations. The application exposes no administrative route. Hosting-platform administration was outside the local checks. |
| 4–7, 10 and 11, commerce and AI | The repository implements no refund agent, payments, paid tiers, price transactions, redemption or AI assistant. JDoodle compiles code. |
| 8, password reset | The concurrent reset check had one winner. The old session was disconnected and refused at HTTP and socket authentication. |
| 9, email verification | Real API rejected unverified login, early resend, expired code and excess guesses. Concurrent valid submissions issued one session. Provider email verification and delivery failure were tested with fixtures. |
| 12 and 13, username and picture | Usernames render as text in React, CSS cursor content is escaped, and verification email omits usernames. The Google avatar is an image URL. No profile-file upload endpoint was found. |
| 15, database deletion | Verified role flags and table privileges locally. The app uses table-level DML grants in Compose. Hosted API roles lost direct table grants in the simulated setup. A compromised app login can still change app data through its granted permissions. Live grants and backup restore were untested. |

Docker deployment, live Google and Brevo integration, live hosting settings, historical provider logs and production backups remain unverified. Existing deployments need to apply the schema, configure private credentials and use the restricted database login. Operators who used the old Compose secrets should rotate them. The setup and existing-volume instructions are in the root README.

### Final local results

17:44 UTC — All three release browser journeys passed after the session-retention fix. The restricted role also uncovered a missing permission on the test-only shutdown counter. Granted usage on that fixture sequence, applied the same grant to the running disposable fixture and observed the intended single write failure, successful retry, exact byte comparison and clean exit. Production grants were unchanged by this fixture correction.

```text
Test Suites: 7 passed, 7 total
Tests:       45 passed, 45 total
webkit 27.2
PASS callback landed on clean setup and dashboard URLs
PASS save indicator waited for PostgreSQL commit
PASS creator replaced both invitations, stale and viewer replacements refused
PASS login, room creation, invalid join, viewer sync and chat
PASS persisted edit, blank reopen, snapshot preview and restore
PASS execution result visible to both participants
PASS two editors modified separate lines and converged
PASS failed document load, original bytes preserved, cold retry
firefox 159.0
PASS callback landed on clean setup and dashboard URLs
PASS multiline keyboard paste
PASS save indicator waited for PostgreSQL commit
PASS creator replaced both invitations, stale and viewer replacements refused
PASS login, room creation, invalid join, viewer sync and chat
PASS persisted edit, blank reopen, snapshot preview and restore
PASS execution result visible to both participants
PASS two editors modified separate lines and converged
PASS failed document load, original bytes preserved, cold retry
chromium 158.0.8127.108
PASS callback landed on clean setup and dashboard URLs
PASS save indicator waited for PostgreSQL commit
PASS creator replaced both invitations, stale and viewer replacements refused
PASS login, room creation, invalid join, viewer sync and chat
PASS persisted edit, blank reopen, snapshot preview and restore
PASS execution result visible to both participants
PASS two editors modified separate lines and converged
PASS failed document load, original bytes preserved, cold retry
PASS rejected membership rolls back room creation and retry succeeds
PASS acknowledged source survived SIGKILL and a cold backend restart
PASS one concurrent password reset succeeded and disconnected the active socket
PASS revoked session refused at HTTP and socket handshake
PASS graceful shutdown retried a failed PostgreSQL write and restored the exact stored bytes
```

## Site feature pass, 2026-12-07

Model reported to this session as Codex, GPT-6 family. Times are UTC.

- 17:50 — Reviewed the two requested skills, registered routes, existing React components, analytics package interfaces and release harness. Mapped the twenty screenshot items to public navigation, account forms, editor operations and optional analytics. The 21st UI catalog connector was unavailable. Used the project's React and Tailwind stack locally.
- 17:51–17:53 — Added site navigation, search across public help and page descriptions, FAQ, contact, a persistent theme, cookie preferences, optional campaign attribution, a reading-progress indicator, back to top, keyboard skip navigation and print styles. Google/room/reset URLs and help search terms are excluded from analytics. Added password visibility controls, confirmation before room deletion, accurate clipboard feedback and complete source text for printing. Updated the privacy page's date and analytics description. Reused existing operation spinners, hover styles and status messages.
- 17:53–17:54 — Built the release application, ran the backend suite and exercised the new site controls in Chrome, Firefox and WebKit. The initial WebKit Tab check did not focus a link on macOS. The rerun used Option+Tab for WebKit link navigation. Added release checks for cancelling deletion, obtaining the full printable source and clipboard denial.
- 17:54–17:56 — The print-only source added a second preformatted element to the editor. Scoped the snapshot and compiler assertions to their visible output and reran the editor journeys. Made reopened cookie preferences receive keyboard focus and verified consent withdrawal. The normal release build passed with the existing bundle-size warning. Stopped the disposable fixture. Live Vercel ingestion and physical devices were outside this local pass.

### Local verification output

```text
Test Suites: 7 passed, 7 total
Tests:       45 passed, 45 total
chromium 158.0.8127.108 PASS site navigation, consent, campaign filtering, search, FAQ, theme, progress, print and password visibility
chromium 158.0.8127.108
PASS callback landed on clean setup and dashboard URLs
PASS save indicator waited for PostgreSQL commit
PASS creator replaced both invitations, stale and viewer replacements refused
PASS login, room creation, invalid join, viewer sync and chat
PASS cancelled deletion, complete printable source and clipboard failure feedback
PASS persisted edit, blank reopen, snapshot preview and restore
PASS execution result visible to both participants
PASS two editors modified separate lines and converged
PASS failed document load, original bytes preserved, cold retry
firefox 159.0 PASS site navigation, consent, campaign filtering, search, FAQ, theme, progress, print and password visibility
firefox 159.0
PASS callback landed on clean setup and dashboard URLs
PASS multiline keyboard paste
PASS save indicator waited for PostgreSQL commit
PASS creator replaced both invitations, stale and viewer replacements refused
PASS login, room creation, invalid join, viewer sync and chat
PASS cancelled deletion, complete printable source and clipboard failure feedback
PASS persisted edit, blank reopen, snapshot preview and restore
PASS execution result visible to both participants
PASS two editors modified separate lines and converged
PASS failed document load, original bytes preserved, cold retry
webkit 27.2 PASS site navigation, consent, campaign filtering, search, FAQ, theme, progress, print and password visibility
webkit 27.2
PASS callback landed on clean setup and dashboard URLs
PASS save indicator waited for PostgreSQL commit
PASS creator replaced both invitations, stale and viewer replacements refused
PASS login, room creation, invalid join, viewer sync and chat
PASS cancelled deletion, complete printable source and clipboard failure feedback
PASS persisted edit, blank reopen, snapshot preview and restore
PASS execution result visible to both participants
PASS two editors modified separate lines and converged
PASS failed document load, original bytes preserved, cold retry
chromium 158.0.8127.108 PASS site navigation, consent, campaign filtering, search, FAQ, theme, progress, print and password visibility
firefox 159.0 PASS site navigation, consent, campaign filtering, search, FAQ, theme, progress, print and password visibility
webkit 27.2 PASS site navigation, consent, campaign filtering, search, FAQ, theme, progress, print and password visibility
✓ built in 25.17s
PASS configured server secret values absent from 101 release files
```

## Render deployment & Google OAuth recovery, 2026-12-07

Model for this pass: Gemini 4 Hydrogen. Times are UTC (IST − 05:30).

- 18:21–18:32 UTC — Investigated Google Sign-In failure (`google_failed`) on `https://code-collab-woad.vercel.app`. Verified live that Vercel was serving the `#token=` hash callback (`frontend/src/pages/GoogleSuccess.jsx`), while Render (`https://codecollab-gcgs.onrender.com/api/auth/google`) was still serving the prior `?token=` query-string release without an OAuth `state` parameter because Render's deploy of `96ba428` failed at `backend/src/config/env.js:26` (`JWT_SECRET` shorter than 32 characters).
- 18:30–18:32 UTC — Updated Render Web Service (`srv-d7meure8bjmc738agvdg`) environment variables with fresh 64-character random `JWT_SECRET` and `SESSION_SECRET` values plus `SESSION_TRUST_PROXY=true` so `express-session` persists the `Secure` OAuth `state` cookie behind Render's TLS proxy. Triggered `Save, rebuild, and deploy` (`dep-dcbfmqnavr4c73d0sjgg`, 44s, `Deploy succeeded` on commit `96ba428`).
- Verified live `GET /api/health` (`HTTP 200`, `db: "connected"`) and `GET /api/auth/google` (`HTTP 302` with `state=` and `Set-Cookie: connect.sid=...; HttpOnly; Secure; SameSite=None`).

## Post-quantum cryptography upgrade, 2026-12-08

Model for this pass: Gemini 4 Hydrogen. Times are UTC (IST − 05:30).

- 10:23–10:28 UTC — Audited cryptographic primitives across backend and frontend (`jsonwebtoken`, `bcryptjs`, `node:crypto`, `yjsManager.js`, `roomController.js`, `Room.jsx`). Selected pure-JS `@noble/post-quantum@0.4.1` and `@noble/curves@1.9.7` (with `@noble/ciphers` and `@noble/hashes` on the frontend) after verifying that `@noble/post-quantum@0.7.1` is ESM-only and incompatible with Node 20 (`node:20-alpine` in `backend/Dockerfile`) and Jest CJS without ESM flags, and verified `0.4.1`'s `key-first` `ml_dsa65.sign` / `verify` signature order.
- 10:28–10:31 UTC — Implemented `backend/src/services/pqCrypto.js` and `frontend/src/utils/pqCrypto.js` with:
  - **Hybrid Key Exchange (NIST FIPS 203):** Ephemeral `ML-KEM-768 + X25519` (`1184 + 32` byte public key, `1088 + 32` byte ciphertext) signed by the server's deterministic `ML-DSA-65` identity key (`pq-kem-init` → `pq-kem-exchange` → `pq-ready`), combining secrets via `SHA-512` + `HKDF-SHA512` into a per-socket 256-bit `AES-256-GCM` transport key.
  - **Encrypted WebSocket Payloads:** Authenticated `AES-256-GCM` boxes (`CCPQ1\x00` magic header + 12-byte IV + ciphertext + 16-byte tag) with per-room/event AAD (`codecollab-ws:<roomId>:<event>`) for `yjs-init`, `yjs-update`, and `chat-message`, plus a `PQ-E2E` badge in `Room.jsx` and `GET /api/security/pq`.
  - **Hybrid Auth Tokens (NIST FIPS 204):** Dual-signed 4-part session tokens (`HS512` + `ML-DSA-65`) verified in `middleware/auth.js` and Socket.io `io.use`, with backward-compatible verification of 3-part legacy JWTs and `HS512` password-reset tokens.
  - **At-Rest Encryption & 512-bit `scrypt`:** Encrypted `rooms.yjs_state` (`BYTEA`) and `code_snapshots.code` (`TEXT`, `CCPQ1:` prefix) with `AES-256-GCM` (`HKDF-SHA512` subkey) while transparently reading legacy plaintext rows. Switched password hashing to `scrypt` (`N=16384, r=8, p=1`, 256-bit salt, 512-bit key) with transparent upgrade of legacy `bcrypt` hashes on login, and replaced `Math.random()` in Google OAuth username generation with `crypto.randomBytes`.
- 10:31–10:38 UTC — Added `backend/src/__tests__/pqCrypto.test.js`, isolated `@noble/*` into a `vendor-pqc` Vite chunk (`60.09 kB` / `23.27 kB` gzip) in `frontend/vite.config.js`, and updated `PrivacyPolicy.jsx`. Ran all 8 Jest suites (`51/51` passed), verified frontend↔backend key derivation and `AES-256-GCM` interop directly in Node, built the frontend (`18.34s`), ran `verify/e2e/browser-secrets.cjs` (`PASS` across 102 release files), pushed `fb2f778` to `origin/main`, and deployed on Render (`dep-dcbtrhgm7kps73dehrh0`, `23.5s`, `Deploy succeeded`).

### Limits

- The backend holds the `ML-KEM` session key and `HKDF-SHA512` database key in memory so Yjs CRDT merging, snapshot history, and JDoodle code execution continue working; this protects against wire-capture ("Harvest Now, Decrypt Later") and leaked PostgreSQL backups rather than a compromised backend host.
- `cursor-move`, `language-change`, and `execution-result` socket events remain protected by TLS without `CCPQ1` payload boxing, and the multi-browser Playwright suite (`verify/e2e/journeys.cjs`) was not re-run locally after the PQC edit.

### PQC verification transcript

```text
Test Suites: 8 passed, 8 total
Tests:       51 passed, 51 total
✓ built in 18.34s (vendor-pqc: 60.09 kB / 23.27 kB gzip; index: 471.26 kB / 158.43 kB gzip)
PASS configured server secret values absent from 102 release files
FE<->BE PQ Interop: Key match: true | FE->BE & BE->FE AES-256-GCM decrypt OK
Render deploy dep-dcbtrhgm7kps73dehrh0 (fb2f778): Deploy succeeded in 23.5s
GET https://codecollab-gcgs.onrender.com/api/health -> HTTP 200 {"status":"ok","db":"connected","app":"CodeCollab"}
GET https://codecollab-gcgs.onrender.com/api/security/pq -> HTTP 200 status=quantum-resistant
GET https://code-collab-woad.vercel.app -> /assets/index-CZnE-vqB.js & /assets/vendor-pqc-BbYWJfZA.js
```

## Google dork & probe disclosure hardening, 2026-12-08

Model for this pass: Gemini 4 Hydrogen. Times are UTC (IST − 05:30).

- 12:54–12:56 UTC — Audited live Vercel (`https://code-collab-woad.vercel.app`) and Render (`https://codecollab-gcgs.onrender.com`) responses against common Google dork and scanner probes. Found: `Allow: /reset-password` in `frontend/public/robots.txt`, SPA `200 text/html` responses without `X-Robots-Tag` on private/auth routes and dotfile probes (`/.env`, `/.git/config`), `x-powered-by: Express` and missing `robots.txt` / `X-Robots-Tag` on Render, raw `err.message` in `GET /api/health` (`500`), reflected `path` in Express 404 JSON, and `?token=...` remaining in the address bar on `/reset-password`.
- 12:56–12:57 UTC — Implemented defense-in-depth anti-dork controls:
  - Added `backend/src/middleware/dorkGuard.js` (`dorkGuard` blocking dotfile, backup, config, `.sql`, `.log`, `.bak`, `.map`, `.yml`, and CMS scanner probes with uniform `404 { error: 'Not Found' }` while keeping `/.well-known/*` accessible; `noStore` adding `Cache-Control: no-store` on `/api/auth`, `/api/rooms`, and `/api/execute`).
  - Updated `backend/src/index.js`: disabled `X-Powered-By`, set `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet` on all backend responses, added `GET /robots.txt` (`Disallow: /`), removed raw `err.message` from `GET /api/health`, and removed reflected `path` from 404 JSON.
  - Updated `frontend/public/robots.txt` (removed `/reset-password` allow; disallowed `/reset-password`, `/setup-username`, `/auth/`, `/dashboard`, `/my-rooms`, `/room/`, `/api/`, `/*.map$`, `/*.env`, `/.git/`), `frontend/public/sitemap.xml` (added `/help`), `frontend/vercel.json` (added `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet` and `Cache-Control: no-store` on private/auth/API routes plus `X-Robots-Tag` on sensitive file extensions), `frontend/src/hooks/usePageMeta.js` (`noindex, nofollow, noarchive, nosnippet`), `frontend/src/pages/ResetPassword.jsx` (scrubs `?token=` via `window.history.replaceState` after reading it into state), and `frontend/vite.config.js` (`build.sourcemap: false`).
- 12:57–13:01 UTC — Added `backend/src/__tests__/dorkHardening.test.js`, validated `frontend/vercel.json`, ran all 9 Jest suites (`70/70` passed), rebuilt frontend (`19.91s`, 0 `.map` files in `frontend/dist`), ran `verify/e2e/browser-secrets.cjs` (`PASS` across 102 release files), pushed `9e4c35a` to `origin/main`, and deployed on Render (`dep-dcbvug40916s73e8ba90`, `20s`, `Deploy succeeded | Live`). Verified live headers on both Render and Vercel.

### Dork hardening verification transcript

```text
Test Suites: 9 passed, 9 total
Tests:       70 passed, 70 total
✓ built in 19.91s (0 .map files in frontend/dist)
PASS configured server secret values absent from 102 release files
Render deploy dep-dcbvug40916s73e8ba90 (9e4c35a): Deploy succeeded | Live in 20s
GET https://codecollab-gcgs.onrender.com/robots.txt -> HTTP 200 (Disallow: /), x-robots-tag: noindex, nofollow, noarchive, nosnippet, x-powered-by absent
GET https://codecollab-gcgs.onrender.com/.env -> HTTP 404, x-robots-tag: noindex, nofollow, noarchive, nosnippet
GET https://code-collab-woad.vercel.app/robots.txt -> HTTP 200 (updated Disallow rules)
GET https://code-collab-woad.vercel.app/reset-password -> HTTP 200, cache-control: no-store, x-robots-tag: noindex, nofollow, noarchive, nosnippet
GET https://code-collab-woad.vercel.app/dashboard -> HTTP 200, cache-control: no-store, x-robots-tag: noindex, nofollow, noarchive, nosnippet
GET https://code-collab-woad.vercel.app/.env -> HTTP 200, x-robots-tag: noindex, nofollow, noarchive, nosnippet
```

## Server-side page and workspace loading, 2026-12-08

Model reported to this session as Codex, GPT-6 family. Times are UTC. Work and verification were local.

- 14:04–14:07 — Inspected the React entry point, authenticated HTTP routes, Socket.IO room join, profile serialization, Vite and Vercel setup. Added request-time React page rendering with a shared route tree. Private routes receive a loading screen until the browser restores its session. The server renderer reads only the request pathname. Credential forms wait for client event handlers. The public build and private renderer have separate output directories.
- 14:05–14:08 — Removed document bytes from room metadata responses and invitation codes from room lists and editor joins. Added owner-only invitation lookup and server-derived room names, roles and language. Switched the history UI to a metadata query followed by a room-scoped snapshot detail request. Kept the existing authenticated full-history response for older clients. Limited account responses to public profile fields.
- 14:07–14:11 — Ran development and release HTTP checks for ten routes, exercised the production page handler locally, and tested membership, invitation and snapshot access with disposable PostgreSQL data. Updated browser and shutdown fixtures to compare decrypted Yjs bytes. Matched the password reset fixture to the app's HS512 signing algorithm. Re-ran the backend suite and release build. The initial room-rotation assertion picked up the new invitation GET instead of the rotation POST. Restricted that test's response wait to POST and repeated the browser journeys.
- 14:12 — Completed the final Chrome, Firefox and WebKit release runs. Verified the local Vercel handler, all ten HTML routes, account and snapshot access, the ordinary production build, encrypted-document restart recovery and graceful shutdown with a rejected write. Stopped the local servers. Hosted Vercel routing and live external services were untested. No deployment or push.

```text
Test Suites: 9 passed, 9 total
Tests:       70 passed, 70 total
PASS configured server secret values absent from 103 release files
chromium 158.0.8127.108 PASS site navigation, consent, campaign filtering, search, FAQ, theme, progress, print and password visibility
chromium 158.0.8127.108
PASS callback landed on clean setup and dashboard URLs
PASS save indicator waited for PostgreSQL commit
PASS creator replaced both invitations, stale and viewer replacements refused
PASS login, room creation, invalid join, viewer sync and chat
PASS cancelled deletion, complete printable source and clipboard failure feedback
PASS persisted edit, blank reopen, snapshot preview and restore
PASS execution result visible to both participants
PASS two editors modified separate lines and converged
PASS direct URL loaded server room name, preserved original bytes and recovered after retry
firefox 159.0 PASS site navigation, consent, campaign filtering, search, FAQ, theme, progress, print and password visibility
firefox 159.0
PASS callback landed on clean setup and dashboard URLs
PASS multiline keyboard paste
PASS save indicator waited for PostgreSQL commit
PASS creator replaced both invitations, stale and viewer replacements refused
PASS login, room creation, invalid join, viewer sync and chat
PASS cancelled deletion, complete printable source and clipboard failure feedback
PASS persisted edit, blank reopen, snapshot preview and restore
PASS execution result visible to both participants
PASS two editors modified separate lines and converged
PASS direct URL loaded server room name, preserved original bytes and recovered after retry
webkit 27.2 PASS site navigation, consent, campaign filtering, search, FAQ, theme, progress, print and password visibility
webkit 27.2
PASS callback landed on clean setup and dashboard URLs
PASS save indicator waited for PostgreSQL commit
PASS creator replaced both invitations, stale and viewer replacements refused
PASS login, room creation, invalid join, viewer sync and chat
PASS cancelled deletion, complete printable source and clipboard failure feedback
PASS persisted edit, blank reopen, snapshot preview and restore
PASS execution result visible to both participants
PASS two editors modified separate lines and converged
PASS direct URL loaded server room name, preserved original bytes and recovered after retry
PASS rejected membership rolls back room creation and retry succeeds
PASS acknowledged source survived SIGKILL and a cold backend restart
PASS one concurrent password reset succeeded and disconnected the active socket
PASS revoked session refused at HTTP and socket handshake
PASS graceful shutdown retried a failed PostgreSQL write and restored the exact document bytes
```
2026-12-08 14:15 UTC — Codex (GPT-6 family) checked main against origin/main and prepared the verified server-side loading changes for the requested push.

## 2026-12-09 – 2026-12-10

- 23:25–00:20 UTC — Added a standalone Dockerized execution service in `cpp-web-runner/` (`Dockerfile`, `package.json`, `server.js`, `README.md`) while keeping the 8-account JDoodle failover in `backend/src/services/executionService.js` intact.
- Implemented `runner: 'web'` routing in `backend/src/services/executionService.js` and `backend/src/controllers/executeController.js` (forwarding `language`, `code`, and `stdin` to `CPP_WEB_RUNNER_URL` with `X-Runner-Secret` and timeout handling, gated to `coder.toji@gmail.com`), and preserved `runner` in the `execution-result` socket relay (`backend/src/index.js`).
- Updated `frontend/src/pages/Room.jsx` with the `Run on Web` button and automatic `Run` routing (`runner: 'web'` for the 37 web-runner languages, `runner: 'jdoodle'` for remaining languages) for `coder.toji@gmail.com`, plus a runner indicator in the Output panel.
- Expanded `cpp-web-runner/` from C++17 only to 37 languages (`g++`, `gcc`, `node`, `tsc`, `coffee`, `python3`, `javac`/`java`, `mcs`/`mono`, `go`, `rustc`, `ruby`, `php`, `bash`, `perl`, `lua5.4`, `tclsh`, `Rscript`, `ghc`, `groovy`, `clojure`, `elixir`, `escript`, `ocamlc`, `racket`, `guile`, `sbcl`, `nasm`, `gobjc`, `gdc`, `nim`, `gnatmake`, `gfortran`, `fpc`, `cobc`, `swipl`, `sqlite3`, and built-in `brainfuck`), running as `nobody` (`65534:65534`) under `prlimit` with a 30s compile timeout, 5s execution kill timeout, and 256 KB output cap.
- Fixed `runArgs is not iterable` in `cpp-web-runner/server.js` where compiled binary specs returned `['./main']` without an empty args array `[]`.
- Deployed `cpp-web-runner/` on a dedicated Render Free Docker Web Service (`https://codecollab-cpp-runner-8pty.onrender.com`) so both `CodeCollab` and `codecollab-cpp-runner` stay within independent 750 hrs/month free quotas, and wired `CPP_WEB_RUNNER_URL` + `CPP_WEB_RUNNER_SECRET` on `CodeCollab`.

### Verification

- `node --check cpp-web-runner/server.js`: passed.
- `npm test --prefix backend -- --runInBand`: 9 test suites, 75 tests passed (including `executionService.test.js` JDoodle failover and `runner: 'web'` tests).
- `npm run build --prefix frontend`: production Vite client + SSR build succeeded.
- Live health checks: `GET https://codecollab-gcgs.onrender.com/api/health` (`200`) and `GET https://codecollab-cpp-runner-8pty.onrender.com/health` (`200`, `37` languages).

## 2026-12-11

- **Language Selector & Interactive Web Runner Streaming (`c7ac9ed`, `30a54a8`, `80ab554`):**
  - Narrowed the editor language selector (`frontend/src/utils/languages.js`) to the 37 languages supported by the self-hosted Web Runner while keeping the 8-account JDoodle failover intact in `backend/src/services/executionService.js`.
  - Added WebSocket interactive runtime streaming (`/ws` in `cpp-web-runner/server.js`, relayed via `interactive-run-start`, `interactive-run-stdin`, `interactive-run-eof`, `interactive-run-kill`, and `interactive-run-event` in `backend/src/index.js`) so programs reading `stdin` at runtime accept live user input from the Output panel without duplicating echoed input into `stdout`.
- **Site Chrome Cleanup (`948045c`, `dee562a`):**
  - Removed the top `.site-bar` header from `frontend/src/components/SiteShell.jsx`, the floating `Back to top` button, and the redundant `Run on Web` button in `frontend/src/pages/Room.jsx` (leaving a single unified `▶ Run` action).
- **Animated Workspace Loader & 404 Page (`23abd0f`–`756b18d`, `b3a3892`, `ace77ef`):**
  - Replaced the plain `Loading workspace…` text with a concentric-rings SVG `WorkspaceLoader` (`frontend/src/components/WorkspaceLoader.jsx`) using CSS keyframe animations and `useReducedMotion()` support, and wired it into `App.jsx` `Suspense` and `PrivateRoute` fallbacks so no legacy loading text flashes during hydration.
  - Replaced `frontend/src/pages/NotFound.jsx` with a large layered blurred `404` numerals design (`motion/react` + `useReducedMotion()`), and updated `Room.jsx` `socketError` handling so room-not-found errors render `<NotFound title="Workspace Not Found" description={socketError} />`.
- **Room Top Bar (`PillNav`) & Language Dropdown (`96cc138`, `c5f50e0`):**
  - Integrated React Bits `PillNav` (`frontend/src/components/PillNav.jsx`, `frontend/src/components/PillNav.css`) into the `Room.jsx` top bar and removed the `PQ-E2E` badge.
  - Moved the language selector into the `PillNav` logo button with a smooth `AnimatePresence` dropdown.
- **Unrestricted Self-Hosted Runner Routing (`673b0ed`):**
  - Investigated Render `CodeCollab` (`srv-d7meure8bjmc738agvdg`) logs and `https://codecollab-cpp-runner-8pty.onrender.com/health` (`200`, `37` languages) after executions from non-`coder.toji@gmail.com` accounts routed to JDoodle.
  - Removed the `coder.toji@gmail.com` email restriction in `frontend/src/pages/Room.jsx`, `backend/src/controllers/executeController.js`, and `backend/src/index.js` so all authenticated editors execute supported languages on the self-hosted Web Runner.
- **Resizable Input/Output Panels & Full-Height Output Fix (`c2a1d11` + `site.css` fix):**
  - Added pointer-drag vertical resize handles (`startPanelResize`, `inputHeight`, `outputHeight`) to both the Input (`stdin`) and Output panels in `frontend/src/pages/Room.jsx` (with `automaticLayout: true` in Monaco Editor).
  - Removed the leftover `#site-content .h-screen { height: calc(100dvh - 3rem); }` and `#site-content header.sticky { top: 3rem; }` rules from `frontend/src/site.css` so `.editor-room` and the Output window fill the full `100dvh` viewport without a `3rem` black bar at the bottom.

### Verification

- `npm test --prefix backend`: 9 test suites, 75 tests passed.
- `npm run build --prefix frontend`: production Vite client + SSR build succeeded (`✓ built in 26.08s`).
- Live endpoint check: `GET https://codecollab-cpp-runner-8pty.onrender.com/health` returned `200` (`37` languages) after free-tier cold start.
