# CodeCollab agent handoff log

Every AI agent working on this repository must log each task here, including investigations and unfinished work. Append entries in chronological order. Preserve other agents’ entries. Older project history is in [ENGINEERING-LOG.md](ENGINEERING-LOG.md).

1. Before starting, read the latest relevant handoff. Check `git status -sb` and `git log -1 --oneline`. Append an entry with the starting point and mark it **In progress**.
2. Update your entry as you work. Before pausing, handing off, committing or finishing, record what you did, what you verified and where to resume. Include the entry with the work when committing.
3. On resuming a paused task, append a new entry referring to the previous one. Never record credentials, tokens, private user data or raw logs containing secrets.

## Entry template

```markdown
### YYYY-MM-DD HH:MM UTC — Agent name — Task
- **Status** — In progress / Paused / Blocked / Complete
- **Picked up from** — Branch, starting commit, prior handoff or user request, existing changes and outstanding work.
- **Work done** — Files changed, decisions and outcomes. For review-only work, summarize findings.
- **Verification** — Checks run and results, including failures or skipped checks and why.
- **Resume here** — Next concrete step, relevant file or command, and any blocker. Write “None” if finished.
```

## Handoffs

### 2026-12-20 19:43 UTC — Codex — Establish the agent handoff log
- **Status** — Complete
- **Picked up from** — Clean `codex/web-runner-isolation` at `225eed1`. The user requested a shared handoff log after the previous push added general guidance in `AGENTS.md` without a task history.
- **Work done** — Created `agent.md` with a reusable handoff template and linked it from the mandatory instructions in `AGENTS.md`.
- **Verification** — Checked local Markdown links and staged whitespace. Skipped application tests because only documentation changed.
- **Resume here** — None for the log. The separate runner deployment still needs an authorized Linux host and the checks in [the runner guide](cpp-web-runner/README.md#verify) before any production switch.
