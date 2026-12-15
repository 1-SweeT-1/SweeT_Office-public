# Feature Spec: Persistent Memory, Live Streaming, Tool History, Compact Chat & Skills Organization

## 1. Requirements
1. **Fix Complete Chat Amnesia (`followUp` / `executeStep` / `runChat`)**:
   - Seed all prior conversation turns into `createConversation()` when running `followUp` or multi-turn `runChat`, rather than sending only `turns[turns.length - 1]`.
   - Persist failed `followUp` errors cleanly onto `existingRun` instead of silently discarding user messages.
2. **Fix Persistent Project Memory Across Sessions**:
   - Inject active `workspaceDir` snapshot (top-level files/folders + compact excerpt from `PROJECT_STATE.md` / `HANDOFF.md` / `DECISIONS.md` / `README.md` if present) and recent completed company runs summary inside `buildSystemPrompt()`, so agents remember ongoing/past projects across chats.
3. **Fix Streaming Cutoffs & Provider/Tool Protocol Bugs**:
   - In `openaiCompat.ts`: always pass `{ role: 'system', content: systemPrompt }` inside `messages` (fixing Gemini models via OpenAI-compat proxies ignoring `requestBody.system`), forward live throttled `onDelta` callbacks during SSE streaming, preserve `tool_calls` on assistant messages, and accept `role: 'tool'` results (`tool_call_id`).
   - In `engine.ts`: pass structured tool results back to conversation cleanly, guarantee a tool-less closing response if the final tool turn returned empty text (avoiding dangling pre-tool filler like `"خليني أبحث..."`), and fix `runStore.ts` `delta` / `step_complete` handlers so previous user/assistant turns stay visible during streaming.
4. **Compact Chat Panel (`OfficePage.tsx`)**:
   - Reduce default chat column width from `26%` (`splitPct=74, minmax(275px, 1fr)`) to compact **`20%`** (`splitPct=80, minmax(230px, 1fr)`), trim header/composer/bubble padding, keep `"متابعة المحادثة"` as 1 slim line, and add a 1-click collapse/restore chat toggle (`توسيع المكتب`).
5. **Audit, Declutter & Categorize Skills (`N:\team\SweeT_Office-data\skills`)**:
   - Archive duplicate `x-*` aliases (19), non-Windows/uninstalled `cli-anything-*` harnesses (16), and niche horror/game-genre Blender presets (20) into `N:\team\SweeT_Office-data\skills\_archive` (preserving reversible backup), leaving ~221 crisp non-overlapping skills with valid SHA-256 manifests.
   - Present categorized skill groups inside `buildSystemPrompt` with a strict **"choose and call `read_skill` immediately — never ask the user what a skill does"** rule.

## 2. What I'm Building
- **Engine & Provider Fixes**: `src/main/engine.ts`, `src/main/providers/openaiCompat.ts`, `src/main/providers/types.ts`, `src/renderer/src/store/runStore.ts`.
- **Workspace & Project Memory Helper**: compact `buildProjectMemoryContext(companyId, workspaceDir)` inside `src/main/engine.ts`.
- **Compact Chat UI**: tighter default layout & quick collapse in `src/renderer/src/pages/OfficePage.tsx`.
- **Skills Cleanup Script & Categorized Router**: archive redundant/unused skills in `N:\team\SweeT_Office-data\skills\_archive` + categorized prompt formatting in `src/main/engine.ts`.
- **TDD Tests**: `tests/task20-memory-streaming-compact.test.tsx`.

## 3. Why It Matters
- Eliminates agents forgetting what the user just said (`"ماشي"` in multi-turn chats) and forgetting active projects.
- Stops frozen/cut-off responses caused by buffered SSE, broken tool-call continuation, and missing `messages[0]` system prompts on `gemini-*` models.
- Gives the Pixel Office 80%+ screen space and removes skill confusion.

## 4. Definition of Done
- Multi-turn `followUp` tests confirm conversation history reaches the provider intact (`turns[0..n-1]` all included).
- Live SSE deltas stream smoothly, `gemini-*` receives `role: 'system'` in `messages`, tool follow-ups never leave dangling pre-tool strings, and workspace `PROJECT_STATE.md`/files + recent runs appear in `buildSystemPrompt`.
- Chat panel renders at compact 20% width (`splitPct=80`) with collapse button and clean bubbles.
- Full `npm run typecheck`, `npm run build`, `npx electron . --smoke-check`, `npm test`, and a live multi-turn `FreeLLMAPI` follow-up + skill test pass 100%, updating `PROJECT_STATE.md` and `HANDOFF.md`.

---

## 5. Post-Build Documentation & Spec Match

### How It Works
- Multi-turn chats (`followUp` and multi-turn `executeStep`) seed the prior 16 conversation turns into `createConversation({ initialMessages, onDelta })`, eliminating amnesia when users follow up with short replies like `"ماشي"`.
- `buildProjectMemoryContext` inspects `workspaceDir` (top-level files + `PROJECT_STATE.md`/`HANDOFF.md`/`DECISIONS.md`/`README.md` excerpts) and reads up to the 4 newest completed company run summaries synchronously from `runs/`, embedding them cleanly in `buildSystemPrompt()`.
- `openaiCompat.ts` places `{ role: 'system', content }` inside `messages` for all OpenAI-compatible models (including `gemini-*`), emits throttled (~65ms) `onDelta` updates during SSE streaming, preserves `tool_calls` on assistant messages, and accepts structured `role: 'tool'` results (`tool_call_id`).
- If post-tool model inference returns empty text without exceeding `MAX_TOOL_FAILURES`, `engine.ts` triggers one clean tool-less closing turn instead of returning pre-tool filler.
- `runStore.ts` preserves prior user turns during `delta` and `step_complete` events, and `OfficePage.tsx` uses a compact `80% / 20%` (`splitPct = 80`, `minmax(230px, 1fr)`) layout with tighter bubbles, `rows={1}` composer, and a collapse toggle.
- `N:\team\SweeT_Office-data\skills` has 221 clean domain-categorized skills (55 duplicate `x-*`, uninstalled non-Windows CLI harnesses, and horror/game-genre templates archived safely under `_archive`).

### How It's Implemented
- [src/main/providers/openaiCompat.ts](file:///N:/team/SweeT_Office-public/src/main/providers/openaiCompat.ts)
- [src/main/providers/anthropic.ts](file:///N:/team/SweeT_Office-public/src/main/providers/anthropic.ts)
- [src/main/engine.ts](file:///N:/team/SweeT_Office-public/src/main/engine.ts)
- [src/renderer/src/store/runStore.ts](file:///N:/team/SweeT_Office-public/src/renderer/src/store/runStore.ts)
- [src/renderer/src/pages/OfficePage.tsx](file:///N:/team/SweeT_Office-public/src/renderer/src/pages/OfficePage.tsx)
- [tests/task20-memory-streaming-compact.test.tsx](file:///N:/team/SweeT_Office-public/tests/task20-memory-streaming-compact.test.tsx) & [tests/task20-compact-chat-ui.test.tsx](file:///N:/team/SweeT_Office-public/tests/task20-compact-chat-ui.test.tsx)

### Spec Match Check
- All 5 requirements match the approved `feature.md` spec and passed TypeScript check, Vite build, Electron smoke check (`ok: true`), all 48 Vitest test files (`316/316`), and live multi-turn `FreeLLMAPI` verification (`followDeltas: 4`, remembered prior topic verbatim). Note: `tests/task16-smart-chat-canvas.test.tsx:116` was updated from checking exact string `'74%'` to asserting `parseInt(...) >= 74` to match the tighter `80%` office / `20%` chat split requested by the user while keeping `splitPct >= 60` strictly enforced.
