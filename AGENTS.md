# Agent Instructions — SweeT Office (`N:\Pro\apps\SweeT_Office-public`)

- Read `PROJECT_STATE.md`, `DECISIONS.md`, and `HANDOFF.md` at session start. Never violate `DECISIONS.md` parity guards (IPC `50 invoke + 4 events`, `DEFAULT_AGENTS` count/prompts, `scriptRuntime().ffmpeg === null` without bundled binaries).
- Layer 1 global skills (`superpowers`, `experienced-llms`, `ponytail`, `egm`, `ui-craft-rules`, `doc-coauthoring`, `graphify`) are loaded globally — never duplicate them into this repository.
- **Layer 2 UI & Design System**:
  - `.agents/skills/impeccable` — lead UI quality & anti-slop skill (must pair with global `ui-craft-rules`).
  - `DESIGN.md` — Linear-inspired dark design tokens derived from `N:\agent-catalog\ui-frontend\awesome-design-md`.
  - Supporting skill already staged locally: `.agents/skills/ui-ux-pro-max`.
- **Layer 2 Architecture Reference**:
  - Use `N:\agent-catalog\architecture\archify` on demand for system architecture diagrams/audits without copying global plugins into the repo.
- **Internal Agent Office Runtime & Memory**:
  - Internal app skills live in `N:\Pro\apps\SweeT_Office-data\skills` (`resolveSkillsDir`) with SHA-256 manifests in `N:\Pro\apps\SweeT_Office-data\skill-manifests`.
  - Cross-run project context loads in `src/main/engine.ts` (`buildProjectMemoryContext`).
- **Permanent Pre-Done Quality Gate**:
  - No future feature or fix is "Done" until `npm run typecheck`, `npm run build`, `npm test`, and `npm run test:e2e` ALL pass (plus screenshot visual inspection via `read_file` for any UI changes).
  - Never duplicate shared contracts (settings keys, IPC event names, fence tags, provider model resolution); import from `src/shared/contracts.ts` in both Main and Renderer.
