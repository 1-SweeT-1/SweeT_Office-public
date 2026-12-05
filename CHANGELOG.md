# Changelog

## Batch 5.1 — Skills folders, run controls, logs hardening (2026-12-05)

- **Default Skills Folder Parity (`src/main/config.ts`, `src/main/engine.ts`)**: Set `createDefaultSettings().skillsDir` to `''` (matching original `setting ? setting : bundledSkillsDir()`) and updated `engine.ts` skill tool execution to resolve via `resolveSkillsDir` instead of falling back to `userData/skills`.
- **Office Run Controls & Approval Queue (`src/renderer/src/pages/OfficePage.tsx`, `src/renderer/src/components/ApprovalModal.tsx`, `src/renderer/src/store/runStore.ts`, `src/main/engine.ts`, `src/main/index.ts`, `src/shared/ipc-schemas.ts`, `src/shared/types.ts`)**: Added per-step **Retry step** on failed steps (re-runs only that step via `followUp` with `retryStepId`, preserving 50 IPC channels), rendered translated **"Waiting for your approval"** / **"بانتظار موافقتك"** with an **Open approval** button on awaiting steps, and updated `ApprovalModal` to dismiss resolved approvals from `useRunStore` so queued approvals advance one at a time.
- **`openWorkspace` Allowlist Hardening (`src/main/security.ts`, `src/main/index.ts`)**: Added `resolveAllowedOpenTarget()` to restrict `openWorkspace` strictly to `'__logs__'`, `'default'`, or known company IDs, rejecting `..`, `/`, `\`, `:`, null bytes, and UNC paths.
- **Packaged App Mock Timing Verification (`src/main/index.ts`)**: Added `--smoke-user-data`, `--smoke-mock-url`, `--smoke-mock-model`, and `--smoke-out` flags to verify real-run timing (`ttftMs`, `durationMs`, `inputTokens`, `outputTokens`, `requestedModel`, `actualModel`) and `app.log` output in isolated temp `userData` directories.

## Batch 5 — Skills layout, stuck run, approvals visibility, timeouts, diagnostics log (2026-12-05)

- **Skills RTL Layout & Trust Badges (`src/renderer/src/pages/SkillsPage.tsx`)**: Fixed grid overflow (`minmax(min(100%, 290px), 1fr)`, `minWidth: 0`, `overflowWrap: anywhere`), added `dir="auto"` 3-line description clamp + expand toggle, separated trusted vs enabled badges (`untrusted - review it before use`), and added a Skills Source Folder row with `chooseSkillsDir` and `resetSkillsDir`.
- **Provider Timeouts, Abort, Error Classification & Diagnostics (`src/main/providers/openaiCompat.ts`, `src/main/providers/catalog.ts`, `src/main/engine.ts`, `src/main/logger.ts`)**: Added configurable first-token timeout (90 s; 300 s for `auto`, `fusion`, or local providers) and idle timeout (120 s), wired `AbortSignal` into `fetch()` and SSE `reader.read()`, classified `ECONNREFUSED` / `401` / `404` / `429` (`Retry-After`) / `5xx` / malformed / early-close errors, recorded per-step TTFT/duration/tokens/requested & actual model, and added rotating scrubbed `userData\logs\app.log` (max 5 × 1 MB) + Settings "Open logs folder" button (`openWorkspace('__logs__')`).
- **Approvals Visibility & Agent Selection (`src/main/index.ts`, `src/renderer/src/App.tsx`, `src/renderer/src/pages/OfficePage.tsx`, `src/renderer/src/components/Sidebar.tsx`, `src/renderer/src/components/TitleBar.tsx`, `src/renderer/src/store/runStore.ts`)**: Fixed `startRun` `emit` to forward `EVENT_APPROVAL` and `EVENT_APPROVAL_DISMISS` (with `flashFrame`), hydrated `pendingApprovals` on mount and window focus, added sidebar/titlebar approval badges and z-index `9999` modal, translated all UI statuses (`translateStatus`), added Cancel & Retry controls, and fixed `OfficePage` single-agent chat selection so the highlighted agent runs.

## Batch 4 — Original parity, default company ID, and skill trust dialog (2026-12-05)

- **`kie_upload` Exact Parity (`src/main/tools/media.ts`, `src/main/engine.ts`)**: Switched to `https://api.kie.ai/api/file-base64-upload` with base64 JSON (`base64Data`, `uploadPath`, `fileName`), original MIME allowlist, 10 MB limit, and host guard ensuring the Kie tool key is only sent to `api.kie.ai`.
- **`find_repos` Exact Parity (`src/main/tools/repos.ts`, `src/main/starwire.ts`)**: Replaced GitHub topic search with Starwire `searchRepos({ q, skillsOnly, limit })` using `query`, `skills_only`, and `count` (1–15, default 8).
- **Default Company ID `"main"` (`src/main/config.ts`, `src/main/runs.ts`, `src/main/index.ts`)**: Aligned default company ID to `"main"`, added `migrateDefaultCompanyId()` and `migrateRunsCompanyId()` for legacy `"default-company"` configs/runs, and enforced `canDeleteCompany()` in the `removeCompany` IPC handler.
- **Provider-less Default Agents (`src/main/config.ts`, `src/main/engine.ts`, `src/main/router.ts`)**: Removed hardcoded `providerId: 'openai'` and `model: 'gpt-4'` from `DEFAULT_AGENTS` so `chooseModel()` selects from configured providers and fails clearly when none are configured.
- **Skill Trust Dialog (`src/main/tools/skills.ts`, `src/renderer/src/pages/SkillsPage.tsx`)**: Added SHA-256, file size, text preview (4 KB; 20 KB for `SKILL.md` and scripts), local-execution warning, and scroll/review gating on `Confirm & Trust`.

## Batch 3B — Pricebook, kie_upload gating, company/department screens (2026-12-05)

- **`kie_upload` Approval Gating (`src/main/engine.ts`, `src/renderer/src/components/ApprovalModal.tsx`)**: External uploads now always require approval (even when `autoApproveWrites` is enabled), require fresh approval when untrusted content is in context, and display file `path`, `size`, and destination `host`.
- **Tool ID Migration (`src/main/config.ts`)**: Bumped `CONFIG_VERSION` to `12` and added idempotent `migrateToolIds()` in `loadConfig()` to map legacy hyphenated tool IDs in `agents[].tools` and `settings.disabledTools` and drop unknown IDs with a warning.
- **Anthropic Pricebook (`src/main/pricebook.ts`, `src/main/engine.ts`)**: Ported `PRICES`, `CACHE_READ_PRICES`, `PREFERRED_MODELS`, and `PREFERRED_FAST_MODELS` from the original bundle and wired `estimateCost()` (including cache read/write pricing) into `recordTask()`.
- **Company & Department Screens + Unused IPC Wiring (`src/renderer/src/pages/AgentsPage.tsx`, `src/renderer/src/store/appStore.ts`, `src/renderer/src/pages/SkillsPage.tsx`, `src/renderer/src/pages/ModelsPage.tsx`, `src/renderer/src/pages/RunsPage.tsx`, `src/renderer/src/App.tsx`)**: Built RTL/LTR dark/light Companies and Departments management UIs (`createCompany`, `updateCompany`, `removeCompany`, `switchCompany`, `saveDepartment`, `removeDepartment`) and wired `inspectRepo`, `testToolKey`, `getRun`, and `pendingApprovals` so all 50 IPC channels are exercised in the renderer.
- **Screenshots (`scripts/screenshots.mjs`)**: Captures 1366x768 RTL light/dark PNGs of Companies, Departments, and Approval modal from the packaged app into `release/screenshots/`.

## Batch 3A — Electron 45, 17 agent tools, and engine caps (2026-12-05)

- **Electron 45.6.1**: Upgraded `electron` from `^35.0.0` (`35.7.5`) to `^45.6.1` (`45.6.1`) and enabled all 9 Electron security fuses including `WasmTrapHandlers: true` in `scripts/after-pack-fuses.cjs` and `scripts/verify-package.mjs`.
- **17 Agent Tools (`kie_upload`, `find_repos`, `get_datetime`)**: Standardized all 17 agent tool IDs to underscore names matching agent definitions, added `kie_upload` (`src/main/tools/media.ts`) and `find_repos` (`src/main/tools/repos.ts`) with `untrusted: true`, `risk`, workspace path confinement, size limits, and SSRF-guarded `safeFetch`, and registered `getDatetimeTool` (`src/main/tools/web.ts`).
- **Engine Caps & Defaults**: Added `SKILL_STEP_TOKEN_CAP = 600000` and `CLOSING_RESERVE = 60000` to `src/main/engine.ts`, updated `SKILL_SCRIPT_TIMEOUT_MS` to `1800000` ms (30 min) in `src/main/tools/skills.ts`, and aligned `MAX_TOOL_ITERATIONS = 6` plus `createDefaultSettings()` (`theme: 'dark'`, `modelPolicy: 'smart'`, `uiScale: 0.9`, `critiqueRounds: 1`, `maxToolIterations: 6`, `maxRunTokens: 600000`) in `src/main/config.ts`.

## M3b — tool layer (2026-12-04) & M3a — tool loop integration

### Done (M3b)
- **`src/main/tools/net.ts`**: SSRF-hardened `safeFetch`. http(s) only, no embedded credentials, `ipaddr.js` public-address check enforced inside the socket's DNS `lookup` (validated address == connected address, so no DNS-rebinding window), manual redirects (max 5) re-validated per hop with caller headers dropped on cross-origin hops, 20 s timeout and 3 MiB default cap with an explicit `truncated` flag. Blocked hosts raise `BlockedRequestError`.
- **`src/main/tools/files.ts`**: workspace-only file tools. `resolveInWorkspace` rejects absolute/drive paths, traversal, Windows device names, names ending in dot/space, invisible/direction-changing characters, and it resolves the nearest existing ancestor through `realpath` so a junction cannot escape the workspace. `list_files`, `read_file` (text/PDF, 400 KB read cap, binary refusal), `view_image` (JPG/PNG, 4 per call, 25 MB each), `write_file` (2 M chars, append, executable/`.git`/symlink refusal, `inspect()` marks `replaces` and `script` warnings and `forceAsk`).
- **`src/main/tools/web.ts`**: `web_search` (Tavily → Brave → keyless DuckDuckGo, serialized + cooled down + cached, rejects irrelevant keyless results), `read_url` (Readability + Turndown for HTML, PDF text via `unpdf`, paging with `start`/`max_chars`), `youtube_transcript` (URL or 11-char id, 30 s blocks).
- **`src/main/tools/repos.ts`**: `find_repos` over the Starwire index (cached 2 days, validated repo names, scored keyword search, `skills_only`), `github_search`, `github_read` (README/file/dir listing, strict `owner/name` check).
- **`src/main/tools/stock.ts`**: Pexels download into the workspace, chosen rendition nearest 1080p, `clips.json` credits appended; key never leaves the main process.
- **`src/main/tools/kie.ts`**: `kie_generate` (create task → poll every 4 s up to 72 min → download up to 8 results into `generated/`) and `kie_upload` (base64, 10 MB, 24 h URL). Error codes 401/402/429 in a HTTP 200 body are handled.
- **`src/main/tools/index.ts`**: registry of **14 tools** + `get_datetime`, plus `toolInfos()` for the settings view. `tools:list` IPC channel added (zod-`null` schema) and exposed through `window.api.listTools()`.
- **Tests**: 53 new tool tests (net 11, files 16, web 8, repos 6, media 6, registry 5, plus helpers). **17 files / 141 tests pass**; typecheck clean; build clean; smoke `SMOKE OK` with `stateOk: true`.

### Done (M3a - tool loop integration)
- **`src/shared/runs.ts`**: Added `RunEvent` union types: `'tool'`, `'approval'`, `'toolResult'` for streaming tool lifecycle events from main to renderer.
- **`src/main/ipc.ts`**: Added `pendingApprovals` Map and `PendingApproval` interface for tracking tool calls awaiting user approval. Added IPC handlers `respondApproval` and `pendingApprovals` with zod validation.
- **`src/main/engine.ts`**: Wired tool loop into `startRun()`:
  - Detects `result.toolCalls` from provider response
  - Emits `'tool'` event (status: 'running') and `'approval'` event with inspection
  - Auto-approves if `autoApproveWrites` is true or tool is 'safe' and not 'untrusted'
  - Executes tool via `runTool()` helper with proper context
  - Emits `'tool'` event (status: 'done'/'denied') and `'toolResult'` event
  - Appends tool result as next message in chat history
  - Continues chat loop until no more tool calls
- **`src/main/tools/types.ts`**: `ToolContext.wait()` available for polling media jobs.
- **Security**: All IPC handlers validated with zod schemas. `scrubSecrets` applied to all error outputs.

### Decisions / deviations (M3b)
- Skill tools (`read_skill`, `copy_skill_file`, `run_skill_script`) are deliberately **not** registered here; they arrive with the skills library in M5 (approval metadata is already modelled in `ToolContext`/`ToolInspection`).
- `kie_generate`/`kie_upload`/`stock_footage` write files without an approval round-trip yet; the dialog and `forceAsk` handling land with the engine loop (M4). Until then these tools are not reachable from a run.

### Decisions / deviations (M3a)
- Tool loop is **synchronous within a single run**: each tool call blocks until result is available before continuing the chat.
- Approval flow uses a **stub** for pending tools: auto-approved if safe, denied otherwise. Event-based UI approval (renderer → main) lands in M4.
- `runTool()` wraps `fetch` with `mode: 'cors'` for renderer-compatible response handling.

### TODO-RECOVER
- `TODO-RECOVER-M4-APPROVAL`: approval dialogs, remembered approvals (one script + one run, 10-min timeout) and "untrusted step cannot write/run" rules need UI implementation.
- `TODO-RECOVER-M4-KEYS`: the Keys screen for `tavily`/`brave`/`pexels`/`kie` is not built; `getToolKey()` is wired to the vault but no UI sets the values yet.
- `TODO-RECOVER-M4-HISTORY`: Conversation history not replayed yet.
- `TODO-RECOVER-M4-STARWIRE`: the Starwire index cache uses the shared store; its UI (repo explorer) and skill-install flow belong to M5.

## M3 slice — one provider, real chat, first screen (2026-12-04)

### Done
- **Provider layer** (`src/main/providers/`): OpenAI-compatible adapter over the `openai` SDK — model listing, streamed chat with usage, finish-reason mapping, stable error codes (`auth`, `rate-limit`, `server`, `network`, `cancelled`), and key scrubbing in every message.
- **`src/main/scrub.ts`**: removes known key shapes, bearer tokens and caller-supplied secrets; used for every provider error before it reaches the UI or a run file.
- **`src/main/engine.ts`**: the first real run — one agent answers one prompt, streams text through `event:run`, saves the turn/step (with usage) atomically, and supports cancellation.
- **IPC** (`src/main/ipc.ts`): `getState`, `addProvider`, `setProviderKey`, `clearProviderKey`, `testProvider`, `updateSettings`, `startRun`, `cancelRun`, `getRun`, `listRuns`; every handler validated with a zod schema and returns `{ok,value}` / `{ok:false,error}`.
- **Preload**: one frozen `window.api` object, no `ipcRenderer` exposure.
- **First screen** (`App.tsx` + CSS): RTL chat shell — providers sidebar, key entry, model list, streamed messages, run history, cancel. Light/dark tokens reused from M1.
- Shared run types moved to `src/shared/runs.ts` so the renderer and the main process share one shape; `Company` moved into `shared/defaults.ts`.
- Local mock OpenAI-compatible server for tests (`tests/helpers/mock-provider.ts`) — no keys, no network, no cost.
- Tests: scrub (5), providers against the mock (5), engine end-to-end against the mock (3). **11 files / 88 tests pass**.
- Typecheck clean; build clean; smoke now also proves `window.api.getState()` works through the bridge (`stateOk: true`).

### Decisions / deviations
- Chose the **vertical slice** (owner request) instead of doing M3 as one block: one provider end to end, then tools and the rest of M3.
- Only OpenAI-protocol providers are offered in this slice; the Anthropic client is deferred to the rest of M3.
- History is not replayed to the model yet: each run sends the current prompt only. Conversation memory belongs with the engine.
- Upgraded **zod 3 → 4.6.7** because 3.x has a high-severity memory-exhaustion advisory. One API change (`z.record` now takes key + value schemas).
- The model list is fetched through `testProvider`; it caches the list and marks the provider `ok`, matching the recovered contract.

### Version check
- Installed `openai@7.69.0` (available), `zod@4.6.7` (security fix over the planned 3.25).
- `npm audit --omit=dev`: 0 vulnerabilities.

### TODO-RECOVER
- `TODO-RECOVER-M3-ANTHROPIC`: native Anthropic adapter and its price use.
- `TODO-RECOVER-M4-HISTORY`: multi-turn conversation memory in the engine.
- `TODO-RECOVER-ASSETS`: real SweeT Office icon/logo still pending.

## M2 — Shared types, defaults, store, vault, config, runs (2026-12-04)

### Done
- `src/shared/types.ts`: the 50 IPC channel names + 4 event names + result/error shapes.
- `src/shared/defaults.ts`: recovered 7 departments, **10** default agents (the plan said 11; the bundle has 10), their prompts/tools, default-skill maps, 4 tool keys, palette, settings defaults (`allowSkillScripts: false`).
- `src/main/store.ts`: atomic JSON (tmp + rename, tmp cleaned on failure), nested folders, corrupt-file fallback, and a hard refusal for paths escaping the data folder.
- `src/main/vault.ts`: safeStorage-backed vault with an injected crypto backend; refuses to store when encryption is unavailable, keeps only `tail` (last 4 chars), never writes plaintext.
- `src/main/config.ts`: load/sanitize/save for settings, companies, departments, agents, providers, schedules; company folders; workspace safety; provider add/update/remove; key set/clear; settings whitelist with clamps.
- `src/main/runs.ts`: run types, UUID filename validation, index summaries (usage per provider), delete per company, interrupted-run repair.
- Main process wires store → vault → config → run repair at startup.
- Tests first (failed with missing modules), then code: **8 files / 75 tests pass**.
- Typecheck clean; build clean; window smoke still OK.

### Decisions / deviations
- Provider **presets and price tables moved into M2** (`src/main/providers/catalog.ts`, data only) because config sanitization must re-derive addresses on every load. Provider clients stay in M3.
- `createCompany` now allows an empty company (no proposal teams). The old build threw when a proposal contained no agents; that made a blank company impossible. Teams, when supplied, still enforce one lead.
- New configs start at `version: 1`; no migrations are carried over from the old app's `CONFIG_VERSION 11` history.
- `saveRun` sets `updatedAt` monotonically so two saves in the same millisecond still sort correctly.
- `readJson` now throws for traversal attempts instead of silently returning the fallback (fail closed).

### Version check
- No new runtime dependencies in M2; nothing to substitute.

### TODO-RECOVER
- Skill discovery/attachment of `DEFAULT_SKILLS` waits for M5 (the library ships empty by owner decision).
- `TODO-RECOVER-ASSETS`: real SweeT Office icon/logo still pending.

## M1 — Skeleton and typecheck (2026-12-04)

### Done
- electron-vite 6 + Electron 45.2.3 + React 19.3.1 + TypeScript 7.0.2 initial project skeleton.
- Product identity: `sweet-office`, `productName` / window title `SweeT Office`, RTL `lang=ar`.
- Main window with `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `webSecurity: true`, `spellcheck: false`, devTools only when unpackaged.
- Single-instance lock, navigation locked to the app, `window.open` denied with http(s)-only external opening, `will-attach-webview` blocked, permission handler allows only `clipboard-sanitized-write`.
- Renderer CSP kept in one source (`src/shared/csp.ts`) and injected into `index.html` at build time.
- Preload exposes an empty frozen `window.api` (the 50 channels arrive in M6).
- Placeholder renderer screen; real UI starts in M7.
- Unit tests first: CSP (5) and URL trust checks (10). All 15 pass.
- `--smoke` run of the built app: title, `dir=rtl`, `lang=ar`, CSP, `window.api`, no `window.require`, React mounted, sandbox/isolation/nodeIntegration — all OK.
- Copied `resources\bin` (ffmpeg, ffprobe, FFMPEG-LICENSE.txt) and `resources\skills\_runtime` from the old install, read-only source.

### Decisions / deviations
- Also copied the ffmpeg runtime DLLs (`avcodec-63.dll`, `avutil-61.dll`, `avformat-63.dll`, `avfilter-12.dll`, `avdevice-63.dll`, `swresample-7.dll`, `swscale-10.dll`): the 632 KB `ffmpeg.exe` is a shared build and does not run without them.
- `allowSkillScripts` default is now `false` (owner decision); not used yet, lands with settings in M2.
- Vitest config uses `.mts` to avoid the Vite native-config-loader warning.

### Version check
- Electron `45.2.3` exists in the registry; all versions below resolve as requested, so no nearest-stable substitution was needed in M1.
  - electron-vite 6.0.0, vite 8.4.1, react 19.3.1, typescript 7.0.2, vitest 5.1.2.

### TODO-RECOVER
- `TODO-RECOVER-ASSETS`: real SweeT Office icon/logo not provided; placeholder wordmark used.
- `TODO-RECOVER`: application menu / keyboard shortcuts and renderer layout are not defined by the spec (M7).
