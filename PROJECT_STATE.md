# Project State

- **Last Updated**: 2026-12-14
- **Current Focus**: Audit + P0/P1/P2 + Security Stage A & Stage B hardening complete on `main` (`864c6c5`, uncommitted).

## Completed Milestones
- `RunsPage.tsx` UI filter-specific empty states with test-first coverage (`task8-runs-page-ui.test.tsx`).
- Workspace resolution / isolation fixes (`engine.ts`, `index.ts`).
- Security batch **Stage A** completed (Items 1, 2, 6, and Item 7 audits), including explicit env allowlist for skill scripts in `src/main/security.ts`, `src/main/tools/skills.ts`, and `src/main/skills.ts`.
- Dev origin trust & error boundary (`864c6c5`).
- Comprehensive audit **P0 + P1** fixes completed test-first (`tests/task11-p0-p1-fixes.test.tsx`): `MarkdownView.tsx` XSS sanitizer, `starwire.ts` & `security.ts` strict `safeFetch` delegation, `tools/media.ts` vault secret lookup & Pexels image endpoint.
- **P2 + Security Stage B** completed test-first (`tests/task12-p2-stageB.test.ts`):
  - `OfficePage.tsx`: lazy-loaded `Office3DModal` (`index-*.js` dropped from `2,137.69 kB` to `1,022.99 kB`, ~52% smaller initial bundle).
  - `AgentsPage.tsx`: removed leftover `console.log`.
  - `tools/media.ts`: fixed Pexels `data.photos` / `data.videos` response parsing and `thUMBNAIL` typo.
  - `browser.ts`: enforced `http:`/`https:` protocol allowlist in `Browser.open()` before `loadURL`.
  - `vault.ts`: `encryptionAvailable()` now checks `safeStorage.isEncryptionAvailable()`.
  - `tests/task8-runs-page-ui.test.tsx`: wrapped state updates / async mount flush in `act(...)` (zero warnings in `RunsPage` tests).
- **Polish & live smoke check (`ok: true`, zero console errors)**:
  - `electron.vite.config.ts`: disabled renderer sourcemaps in production (`sourcemap: false`) — eliminated CSP console errors and dropped 4.5 MB of `.map` files.
  - `src/main/index.ts`: aligned `--smoke-check` `invokeCount` assertion to `51` (`50 CHANNELS + isRunActive`, matching `task4-cancel.test.ts`), and updated screenshot mock host to `api.kie.ai`.
  - `src/renderer/src/pages/AgentsPage.tsx`: fixed Arabic/English pluralization for department agent counts (`وكيل واحد` / `وكيلان` / `3–10 وكلاء`).
  - Visually verified real Electron screenshots (`companies-dark`, `departments-light`, `skills-dark`, `approval-light`).
- **Post-live-test polish (`tests/task13-polish.test.ts`)**:
  - Live API verified end-to-end against `FreeLLMAPI` (`http://127.0.0.1:31415/v1`): `vault.json` decrypted via DPAPI, `/v1/models` returned 373 models in 62ms, `/v1/chat/completions` returned `LIVE_OK` (`sensenova/sensenova-6.8-flash-lite`).
  - `src/main/providers/openaiCompat.ts`: added abortable retry (up to 2 retries, 500ms/1000ms backoff) on transient `502` / `503` responses (preserving immediate failure on `429`/`500` per `batch5.test.ts`).
  - Removed unused `openai` dependency (12 packages removed) and deleted leftover local `logs/` directory.
  - Preserved `scriptRuntime().ffmpeg === null` when `resources/bin/` has no bundled FFmpeg (required by `tests/public-release.test.ts`).

## Open Issues / Blockers
- Remaining minor `act(...)` warnings in `tests/batch5-1-ui.test.tsx` (non-failing).
- Large files (`engine.ts`, `index.ts`, `SkillsPage.tsx`, `ModelsPage.tsx`, `AgentsPage.tsx`) can be split incrementally when modifying them.

## Next Step
1. Review `git status` / `git diff` and commit uncommitted changes when ready (no auto-commit).
2. Run manual desktop smoke check (`npm run dev` / packaged build) to verify live UI & 3D modal lazy loading.
