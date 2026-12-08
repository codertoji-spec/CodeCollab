# Local end-to-end verification

The original backend suite passed 31/31 and Vite produced a release bundle. The release browser journey then stopped at the editor with external requests blocked. That pass finished with 34/34 tests. The subsequent engineering pass is recorded in [the engineering log](../../ENGINEERING-LOG.md). Installed application package versions matched both lockfiles.

The browser checks run Express, Socket.IO, Vite and PostgreSQL 15.20. They seed two verified accounts, sign in through the form and drive Monaco through the browser. A separate PostgreSQL client reads the snapshot rows and decodes the saved Yjs bytes. The execution success fixture returns a known response only for the expected language, source and stdin. No credentials for external services are used.

## Observations

| Short reproduction | Before | Verified after |
|---|---|---|
| Interrupt the first document read and retry | The manager returned an empty document eligible for persistence | The read rejects, the cache stays empty and retry restores the original code. A browser also saw a join error for unreadable stored bytes and recovered after repair. |
| Send SIGTERM while a document write fails | The server logged “All rooms flushed” after PostgreSQL rejected writes | Shutdown closes connections, reports the failure and retries. The fixture requires exit zero and exact stored bytes after a deliberately rejected write. |
| Interrupt a five-second autosave | The timer's callback rejected after scheduling a retry. An unhandled rejection can terminate Node. | The background callback handles the rejection. Its retry writes the latest edit. Tested with a controlled database failure in Jest. |
| Delete all source, wait for persistence, close and reopen | The welcome template replaced the empty source | A snapshot of the reopened buffer contained exactly zero characters. |
| Open the room while the Monaco CDN is unavailable | The editor never appeared | Both Vite dev and the release bundle load the pinned local Monaco editor. |
| Open the viewer at 390 × 844 | Chat started at x=515 and the open panel clipped the editor | The controls wrap, chat starts collapsed and the viewer can open chat and send a message. |
| Display a compiler response with HTTP-style status 200 | The app reported process exit 200, including for a fixture with exit code 1 | The app preserves the reported process exit code and labels an absent exit code unavailable. |

## Repeat from the repository root

Use Node 22 and npm. Ports 45000, 45173 and 45432 must be free. The harness creates a new database directory for each server run and removes it on shutdown. Leave the server running in one terminal while running the journeys in another.

```sh
npm ci --prefix backend
npm ci --prefix frontend
npm --prefix backend test -- --runInBand
npm install --prefix /tmp/cc-qa --no-audit --no-fund embedded-postgres@15.20.0-beta.19 playwright-core@1.65.2
/tmp/cc-qa/node_modules/.bin/playwright-core install chromium firefox webkit
```

**Terminal 1, release build and local compiler fixture**

```sh
NODE_PATH=/tmp/cc-qa/node_modules node verify/e2e/serve.cjs --release --compiler-fixture --check-shutdown
```

**Terminal 2, after Vite prints its local URL**

```sh
export NODE_PATH=/tmp/cc-qa/node_modules
node verify/e2e/journeys.cjs chromium --compiler-fixture
node verify/e2e/journeys.cjs webkit --compiler-fixture

# macOS Firefox needed its own application-support directories on this machine.
fixture_dir=$(mktemp -d /tmp/cc-mozilla.XXXXXX)
mkdir -p "$fixture_dir/Library/Application Support/Firefox/Profiles" "$fixture_dir/Library/Caches/Firefox/Profiles"
CFFIXED_USER_HOME="$fixture_dir" MOZ_LEGACY_PROFILES=1 node verify/e2e/journeys.cjs firefox --compiler-fixture
```

For the exact installed Chrome used in this run, prefix the Chromium command with `CHROMIUM_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'`. Press Enter in terminal 1 after the browser commands finish.

**Development server and execution failure**

```sh
# Terminal 1
NODE_PATH=/tmp/cc-qa/node_modules node verify/e2e/serve.cjs
# Terminal 2
NODE_PATH=/tmp/cc-qa/node_modules node verify/e2e/journeys.cjs chromium
```

## Coverage and limits

On macOS 27.2.1 arm64 with Node 22.23.5, the release journeys passed in Chrome 158.0.8127.108, Firefox 159.0 and WebKit 27.2. Each used a 1280 × 850 editor and a 390 × 844 viewer. Checks include invalid password and room code, keyboard submission, live chat, concurrent edits by two users, close and reopen via My Rooms, rejected snapshot followed by successful retry, exact snapshot preview and restore, compiler-result broadcast, and cold document load after a failed read. The dev journey also checked the message and nonzero exit shown to both users when execution credentials are missing.

Live JDoodle, Brevo, Google OAuth, deployment headers, physical mobile devices and the ten-minute snapshot interval were untested. The README describes online collaboration. Full offline reload and editing were untested. The release build emits the existing Vite chunk-size warning. A permanent PostgreSQL outage can keep graceful shutdown waiting. A forced kill can still discard unsaved memory.

Firefox 159 initially failed to create its default profile. The isolated-profile command above worked. An additional Firefox 153 launch timed out before navigation. During harness development, Firefox duplicated the first line when Playwright injected a multiline string through a single `keyboard.insertText` call. Standard line entry and a real keyboard copy/paste both persisted the exact text. The Firefox journey retains the copy/paste check.

The regression assertions live in `backend/src/__tests__/yjsManager.test.js` and `backend/src/__tests__/executionService.test.js`. The browser actions, source fixture, expected rows and independent database checks are in `verify/e2e/journeys.cjs`. Each successful journey prints the browser version and a PASS line for each completed group.

With the fixture server running, execute `node verify/e2e/durability.cjs` to check transaction rollback, session revocation at connection time and recovery of an acknowledged edit after SIGKILL. It launches a separate disposable backend on port 45001.

The invitation journey replaces both codes from the share dialog, checks that both old codes are rejected, and checks that stale and viewer replacement requests leave the new invitation valid. The durability check also submits two concurrent password resets against a disposable account and requires exactly one success plus disconnection of the old socket.

## Account and database security checks

Start the release fixture in terminal 1 as above. Its backend now connects as a dedicated application role using the grants shipped with Compose. The harness uses the database owner separately to prepare fixtures and inspect saved records.

```sh
# Terminal 2
node verify/e2e/account-boundaries.cjs
node verify/e2e/hosted-grants.cjs
node verify/e2e/durability.cjs
```

The first command checks database privileges, email verification, concurrent use of a verification code, private-room reads, viewer writes, leaving a room and owner deletion. The hosted-grants check creates temporary API roles with broad default grants and verifies that applying the schema removes their table permissions. The durability check covers concurrent reset and session revocation. The three browser journeys exercise the Google callback screen using a disposable local session. Provider identity and delivery failures have Jest fixtures.

To compare configured server secret values against a local frontend build, run the following from the repository root. The command prints only the result and file count. An optional directory argument selects another release build.

```sh
JWT_SECRET=local-browser-check-canary npm --prefix frontend run build
JWT_SECRET=local-browser-check-canary node verify/e2e/browser-secrets.cjs
```

## Site navigation and visitor preferences

Start the release fixture as described above. From the repository root, run the following with the same browser path and Firefox profile environment variables as the editor journeys.

```sh
export NODE_PATH=/tmp/cc-qa/node_modules
for engine in chromium firefox webkit; do
  node verify/e2e/site-features.cjs "$engine" || break
done
```

The site checks use a 390 × 720 viewport. They verify keyboard skip navigation, theme persistence, mobile navigation, help search and FAQ results, password visibility, sticky navigation, reading progress, back to top and print media. The consent check inspects the local analytics queue, checks that only permitted campaign parameters survive, and blocks external requests. The editor journey also checks cancelling room deletion, printable source and clipboard failure feedback.

## Server-rendered pages and private data loading

Start the release fixture above, then run these checks from the repository root.

```sh
node verify/e2e/server-pages.cjs
node verify/e2e/account-boundaries.cjs
```

The first command reads HTML without executing browser JavaScript. It checks ten routes, cache headers, credential form initialization and reset-token exclusion. The second checks the fields in room summaries, owner-only invitation retrieval, snapshot summaries, selected snapshot contents and access after leaving a room. The existing browser journeys verify direct room links and compare decoded PostgreSQL document state against known source using the fixture key.
