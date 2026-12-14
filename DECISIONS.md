# Architectural & Design Decisions

> Log key decisions and their rationale here. Never silently revert a logged decision without asking.

## [2026-12-05] Fixed IPC Contract (`CHANNELS`)
- **Choice**: Keep `CHANNELS` strictly at `50 invoke + 4 events` (no new IPC channels during fixes/security batches).
- **Why**: Prevent unauthorized IPC surface expansion and keep renderer/main contract stable.
- **Alternatives Rejected**: Adding new ad-hoc IPC channels for security/UI tweaks.

## [2026-12-05] Test-First & No Auto-Commit/Push
- **Choice**: Always write failing tests first before fixes; never weaken/delete existing tests; never run `git add`/`commit`/`push` automatically; never print/log secret values.
- **Why**: Strict safety & regression discipline for security work.
- **Alternatives Rejected**: Fix-first or auto-committing unreviewed changes.

## [2026-12-05] Strict `safeFetch` & Skill Script Env Allowlist
- **Choice**: Enforce strict `safeFetch` for all agent-initiated fetches and `starwire`; keep configured LLM provider clients on a separate path (local `127.0.0.1` allowed, `http`/`https` only). Pass explicit env allowlist to skill scripts instead of spreading `process.env`.
- **Why**: Prevent SSRF and leaking secrets/environment variables into skill execution.
- **Alternatives Rejected**: Forwarding full `process.env` or relaxing `safeFetch`.
