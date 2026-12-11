# CodeCollab Web Runner (`cpp-web-runner`)

Standalone Dockerized execution service supporting **37 languages** (C++, C, JavaScript, TypeScript, CoffeeScript, Python 3, Java, C#, Go, Rust, Ruby, PHP, Bash, Perl, Lua, Tcl, R, Haskell, Groovy, Clojure, Elixir, Erlang, OCaml, Racket, Scheme, Common Lisp, NASM, Objective-C, D, Nim, Ada, Fortran, Pascal, COBOL, Prolog, SQL, and Brainfuck).

## Security & Isolation

- Creates a temporary directory for each submission and attempts to remove it after the job.
- Executes user code as `nobody` (`uid`/`gid` `65534`) under `prlimit` CPU/process/memory caps.
- Enforces a 30s compile timeout, 5s wall-clock execution kill timeout, and 256 KB output cap.
- Stores **zero** database, JWT, or OAuth secrets.

Compilation and execution currently share the service container. Separate per-job filesystem and network isolation still needs to be implemented.

## Environment Variables

- `CPP_WEB_RUNNER_ENABLED`: Set to `false` to pause the runner. The runner is available by default when the backend has its URL and secret and the runner has a matching secret.
- `RUNNER_SECRET`: Shared secret required in the `X-Runner-Secret` header for batch and interactive runs.
- `PORT`: HTTP port (defaults to `7860`; Render injects `PORT` automatically).

## Endpoints

- `GET /health` — Returns `{ "status": "ok", "runner": "web", "languages": [...], "count": 37 }` for uptime pinging.
- `POST /run` — Requires `X-Runner-Secret` header and JSON body `{ "language": "cpp", "code": "...", "stdin": "..." }`.
