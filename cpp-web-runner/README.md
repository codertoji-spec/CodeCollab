---
title: CodeCollab C++ Web Runner
emoji: ⚡
colorFrom: blue
colorTo: green
sdk: docker
app_port: 7860
pinned: false
---

# CodeCollab C++ Web Runner

Standalone C++17 (`g++ -std=c++17 -O2`) execution service designed for Hugging Face Docker Spaces.

## Environment Variables (Hugging Face Space Secrets)

Set **only** the runner shared secret in the Space settings:

- `RUNNER_SECRET`: Shared secret required in the `X-Runner-Secret` header on `POST /run`.

Do **not** store any database, JWT, or OAuth secrets in this Space.

## Endpoints

- `GET /health` — Returns `{ "status": "ok", "runner": "web" }` for uptime pinging.
- `POST /run` — Requires `X-Runner-Secret` header and JSON body `{ "code": "...", "stdin": "..." }`.
