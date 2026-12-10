# CodeCollab Web Runner (`cpp-web-runner`)

Standalone Dockerized execution service supporting **37 languages** (C++, C, JavaScript, TypeScript, CoffeeScript, Python 3, Java, C#, Go, Rust, Ruby, PHP, Bash, Perl, Lua, Tcl, R, Haskell, Groovy, Clojure, Elixir, Erlang, OCaml, Racket, Scheme, Common Lisp, NASM, Objective-C, D, Nim, Ada, Fortran, Pascal, COBOL, Prolog, SQL, and Brainfuck).

## Security & Isolation

- Runs each submission in an isolated temporary directory removed in `finally`.
- Executes user code as `nobody` (`uid`/`gid` `65534`) under `prlimit` CPU/process/memory caps.
- Enforces a 30s compile timeout, 5s wall-clock execution kill timeout, and 256 KB output cap.
- Stores **zero** database, JWT, or OAuth secrets.

## Environment Variables

- `RUNNER_SECRET`: Shared secret required in the `X-Runner-Secret` header on `POST /run`.
- `PORT`: HTTP port (defaults to `7860`; Render injects `PORT` automatically).

## Endpoints

- `GET /health` — Returns `{ "status": "ok", "runner": "web", "languages": [...], "count": 37 }` for uptime pinging.
- `POST /run` — Requires `X-Runner-Secret` header and JSON body `{ "language": "cpp", "code": "...", "stdin": "..." }`.
