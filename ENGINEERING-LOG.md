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
