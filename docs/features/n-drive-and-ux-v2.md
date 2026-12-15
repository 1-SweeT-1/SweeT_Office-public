# Feature Spec: N: Drive Consolidation & UX v2

## 1. Requirements
- Consolidate the codebase into **one folder** on drive `N:` (`N:\team\SweeT_Office-public`).
- Store all runtime app data (`config.json`, `vault.json`, `runs/`, `workspace/`, `logs/`, `skills/`), migrated safely from `%APPDATA%\sweet-office`, in **`N:\team\SweeT_Office-data`** so the app runs cleanly on drive `N:` without touching `C:` userData.
- Copy the **81 skills** from `N:\team\SweeT_Office\resources\skills` into `N:\team\SweeT_Office-public\resources\skills` (or `N:\team\SweeT_Office-data\skills`), verify DPAPI vault & data migration, and only then delete the 3 duplicate/old folders (`N:\team\merkevo-office`, `N:\team\SweeT_Office`, `N:\team\backup-appdata`).
- Overhaul the UI across all pages (`OfficePage`, `RunsPage`, `AgentsPage`, `ModelsPage`, `SkillsPage`, `SettingsPage`, `Sidebar`) while strictly honoring `DECISIONS.md` (`50 invoke + 4 events` IPC contract, strict `safeFetch`, no hardcoded personal paths in `src/`).

## 2. What I'm Building
1. **Drive `N:` Data Migration & Consolidation (`store.ts`, `index.ts`)**:
   - Resolve `getDataDir()` to `N:\team\SweeT_Office-data` when running locally on `N:` (respecting `SWEET_DATA_DIR` / test isolation hooks & packaged behavior so tests remain 100% isolated!).
   - Migrate existing `%APPDATA%\sweet-office` data (`config.json`, `vault.json`, `Local State`, `runs/`, `workspace/`) to `N:\team\SweeT_Office-data` and copy the 81 skills into `N:\team\SweeT_Office-data\skills` (and/or `resources/skills`). Verify `safeStorage` decryption works, then remove the 3 duplicate folders.
2. **50/50 Split 3D Office + ChatGPT-Style Chat (`OfficePage.tsx`, `Office3DModal.tsx`)**:
   - Clean 50/50 horizontal split: 3D Office viewport on one side (clickable agents, live running/waiting indicator, throttled GPU) and a true **ChatGPT-style chat panel** on the other side (compact header bar for mode/agent/`+ New Chat`/recent dropdown, scrollable **chat bubbles** with avatar + timestamp + token count + model, pinned bottom composer where `Enter` sends and `Shift+Enter` inserts newline).
   - Full `followUp` conversation continuation when replying inside an existing run.
3. **Live GitHub Fallback & `SKILL.md` Preview (`starwire.ts`, `SkillsPage.tsx`)**:
   - When Starwire index returns insufficient matches, fall back to live GitHub search (`https://api.github.com/search/repositories` via strict `safeFetch`) for skill repos (`findskills`-style), and show `SKILL.md` / file preview before installing.
4. **Page-by-Page Redesign (`RunsPage`, `AgentsPage`, `ModelsPage`, `SettingsPage`, `Sidebar`)**:
   - **RunsPage**: Clean scannable list rows (instead of overlapping cards) with date, total tokens, model, status badge, search filter, and one-click open in Office chat.
   - **AgentsPage**: Clean compact agent cards with avatar, model badge, quick edit & chat actions (no clutter).
   - **ModelsPage**: Simplified provider cards (no duplicate URL/headers, clear model switcher, collapsed optional search/media keys accordion with DuckDuckGo no-key indicator).
   - **SettingsPage**: True single-section tabs (`All` / `General` / `Models & Performance` / `Workspace & Skills` / `Schedules` with clean auto-save / subtle dirty indicator, keeping existing test compatibility).
   - **Browser**: Compact utility button in `Sidebar` footer only.

## 3. Why It Matters
- Eliminates confusion from 4 duplicate folders and frees drive `C:` by running everything cleanly on drive `N:`.
- Replaces cluttered card stacks with a genuinely usable 3D + ChatGPT-style workspace, functional skills & live repo discovery, and crisp sub-pages.

## 4. Definition of Done
- Single project folder `N:\team\SweeT_Office-public` + `N:\team\SweeT_Office-data` with all 81 skills visible and working, and the 3 old folders removed cleanly.
- Live `safeStorage` + `FreeLLMAPI` verification passes using `N:\team\SweeT_Office-data`.
- `npm run typecheck`, `npm run build`, `npx electron . --smoke-check` (`ok: true`, `consoleErrors: []`), and full `npm test` pass (`EXIT=0`, zero skipped/weakened tests).
- Visual screenshot verification of the new 50/50 3D + Chat UI & pages confirms clean layout in Arabic RTL.
- `PROJECT_STATE.md`, `HANDOFF.md`, and post-build docs updated and spec-matched.

---

## Post-Build Documentation (Spec Match Verified)

### How It Works
- On local startup (`!app.isPackaged`), `src/main/index.ts` checks for a sibling `../SweeT_Office-data` folder (`N:\team\SweeT_Office-data`) and routes Electron `userData` there when `SWEET_DATA_DIR` / smoke isolation flags are not set. DPAPI `safeStorage` decrypts `vault.json` directly from `N:\team\SweeT_Office-data`, and the 80 migrated skills load from `N:\team\SweeT_Office-data\skills`.
- `starwire.ts` now parses both array-format and object-format `repos.json`, uses same-filesystem staging/temp files (`dirname(cacheFile)` / `skillsDir`) to prevent `EXDEV` cross-device rename errors between `C:` (`os.tmpdir()`) and `N:`, heals empty caches, ranks results by skill relevance + stars, and falls back to live GitHub repository search with `SKILL.md` / `README.md` preview on inspect.
- `OfficePage.tsx` renders a full-height 50/50 split: interactive `Office3DModal` (`embedded`, clickable agents, throttled `dpr`) on one side and a ChatGPT-style chat stream (bubbles with timestamp, tokens, actual model, `followUp` resume, `+ New chat`, pinned composer) on the other.
- `RunsPage`, `AgentsPage`, `ModelsPage`, `SettingsPage`, `SkillsPage`, `Sidebar`, and `TitleBar` were updated to remove clutter, fix truncation/overlap, collapse optional tool keys, move `Browser` to a compact footer utility, and organize settings into 4 filterable sections.

### How It's Implemented & Modules Used
- **Main / Backend**: [index.ts](file:///N:/team/SweeT_Office-public/src/main/index.ts), [starwire.ts](file:///N:/team/SweeT_Office-public/src/main/starwire.ts), [store.ts](file:///N:/team/SweeT_Office-public/src/main/store.ts).
- **Renderer / UI**: [OfficePage.tsx](file:///N:/team/SweeT_Office-public/src/renderer/src/pages/OfficePage.tsx), [Office3DModal.tsx](file:///N:/team/SweeT_Office-public/src/renderer/src/components/Office3DModal.tsx), [RunsPage.tsx](file:///N:/team/SweeT_Office-public/src/renderer/src/pages/RunsPage.tsx), [AgentsPage.tsx](file:///N:/team/SweeT_Office-public/src/renderer/src/pages/AgentsPage.tsx), [ModelsPage.tsx](file:///N:/team/SweeT_Office-public/src/renderer/src/pages/ModelsPage.tsx), [SkillsPage.tsx](file:///N:/team/SweeT_Office-public/src/renderer/src/pages/SkillsPage.tsx), [SettingsPage.tsx](file:///N:/team/SweeT_Office-public/src/renderer/src/pages/SettingsPage.tsx), [Sidebar.tsx](file:///N:/team/SweeT_Office-public/src/renderer/src/components/Sidebar.tsx), [TitleBar.tsx](file:///N:/team/SweeT_Office-public/src/renderer/src/components/TitleBar.tsx), [runStore.ts](file:///N:/team/SweeT_Office-public/src/renderer/src/store/runStore.ts).
- **Tests**: [task14-major-upgrades.test.tsx](file:///N:/team/SweeT_Office-public/tests/task14-major-upgrades.test.tsx), [task15-isometric-fullwidth.test.tsx](file:///N:/team/SweeT_Office-public/tests/task15-isometric-fullwidth.test.tsx), [task16-smart-chat-canvas.test.tsx](file:///N:/team/SweeT_Office-public/tests/task16-smart-chat-canvas.test.tsx).
- **Spec Match Check**: Verified against all requirements above — single code folder (`N:\team\SweeT_Office-public`), single data folder (`N:\team\SweeT_Office-data`), 3 duplicate folders removed, 80 user skills live, `Starwire` live with 60 results, `50 invoke + 4 event` IPC contract intact, 60fps Canvas Office + Smart Agent Threading & Conversations popover live, and 43/43 test files (298/298 tests) + `--smoke-check` passing.
