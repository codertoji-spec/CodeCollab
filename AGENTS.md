# Working on CodeCollab

## Required handoff for every AI agent

Read [agent.md](agent.md) before starting any task. Append your starting point there, then update your entry with work completed, verification and the next step before you stop or commit. Follow the template even for reviews and interrupted tasks.

## Environment

Use Node.js 22 and npm. Each package has its own lockfile. Run commands from the repository root unless a step changes directories.

## Checks by area

- **Backend** — Install with `npm ci --prefix backend`. Run `npm --prefix backend test -- --runInBand` for Express, authentication, rooms and collaboration changes.
- **Frontend** — Install with `npm ci --prefix frontend`. Run `npm --prefix frontend run build` and exercise changed interactions in the browser.
- **Android** — Follow [the app guide](android/README.md). `android/signing.jks` signs releases. Keep it out of Git, and never replace it.
- **Persistence** — Follow `.github/workflows/verify.yml` to load the schema into disposable PostgreSQL on loopback port 45432 before running `node verify/e2e/durability.cjs`. Keep test data out of production.
- **Web Runner** — Follow [the runner guide](isolated-web-runner/README.md) to build the job image on the target Linux architecture. With the gateway stopped in staging, run `cd isolated-web-runner && node --test test/isolation.test.js` as the service user.
- **Ad assets** — Run `npm ci --prefix ad` and `cd ad && npx tsc --noEmit`. The render script regenerates the CSV, props and videos. Edit the matrix source before rendering.

Run `npm audit --prefix backend --omit=dev --audit-level=high` and the same command for both `--prefix cpp-web-runner` and `--prefix isolated-web-runner` for the runtime dependency checks. Report skipped checks and their prerequisites.

## Deployment boundaries

Keep credentials in ignored environment files or the service manager. Use placeholders in examples. Leave `AUTH_PROXY_HOPS` at zero unless the proxy chain is verified.

Preserve all 37 languages, live input and Stop. Keep jobs in separate rootless Podman containers with cgroups v2, network restrictions, resource limits and timeouts. Preserve NASM support on ARM64.

A branch push does not authorize a production switch. Keep the existing runner online until the target host passes the [verification checklist](isolated-web-runner/README.md#verify), including HTTPS, WebSockets, isolation, concurrency, cleanup and recovery. Preserve rollback settings securely and restore them if production checks fail.
