# SweeT Office — Architectural Dependency Graph (Graphify)

> **Verified Snapshot**: 59 TypeScript/TSX modules · **24,068 LOC** · **0 circular imports** · **50 IPC invoke channels + 4 event channels**.

## 1. System Architecture & Data Flow

```
flowchart LR
  subgraph Renderer["Renderer (React + Zustand)"]
    App["App.tsx (205 LOC)<br/>Router + ApprovalModal Host"]
    Office["OfficePage.tsx (1,497 LOC)<br/>Chat + 2D Office + Composer"]
    Pages["Other Pages (6)<br/>Skills 1,457 · Agents 1,117 · Models 1,077<br/>Runs · Browser · Settings"]
    Stores["Zustand Stores<br/>appStore (393) · runStore (601)"]
    Modal["ApprovalModal.tsx (252 LOC)"]
  end

  subgraph Preload["IPC Bridge (50 invoke + 4 events)"]
    Bridge["preload/index.ts<br/>window.api"]
  end

  subgraph Main["Main Process (Electron / Node)"]
    Index["main/index.ts (1,377 LOC)<br/>50 IPC Handlers"]
    Engine["main/engine.ts (3,113 LOC)<br/>Run Loop · Approvals · Delegation · Verifier"]
    Router["main/router.ts<br/>Provider/Model Selection"]
    Providers["providers/<br/>openaiCompat (653) · anthropic · catalog"]
    Tools["tools/ (17 tools)<br/>skills · terminal · files · web · media · net · repos"]
    Security["main/security.ts<br/>Env Allowlist · URL/Path Guards"]
    Persistence["store.ts · config.ts (802) · runs.ts · vault.ts · skills.ts"]
  end

  subgraph Disk["Runtime Data (SweeT_Office-data)"]
    ConfigFile["config.json (Agents, Settings, Providers)"]
    RunsDir["runs/index.json + runs/<id>.json"]
    SkillsDir["skills/<id>/SKILL.md + skill-manifests/*.json"]
    WorkspaceDir["workspace/work/<project>/"]
  end

  App --> Office & Pages & Modal
  Office & Pages --> Stores
  Stores --> Bridge
  Bridge <--> Index
  Index --> Engine & Persistence
  Engine --> Router & Tools & Security & Persistence
  Router --> Providers
  Tools --> Security
  Persistence <--> ConfigFile & RunsDir & SkillsDir
  Tools <--> WorkspaceDir & SkillsDir

```

## 2. Module Inventory & Metrics

| Layer | Module | LOC | Out-Imports | Fan-In | Role / Risk | 
| ----- | ----- | ----- | ----- | ----- | ----- | 
| Main | `main/engine.ts` | 3,113 | 17 | 1 | **God Module** — run loop, tool dispatch, approvals, delegation, disk verifier | 
| Renderer | `renderer/src/pages/OfficePage.tsx` | 1,497 | 4 | 1 | **God Page** — chat stream, 2D office sprites, composer, run switcher | 
| Renderer | `renderer/src/pages/SkillsPage.tsx` | 1,457 | 3 | 1 | Large page — skill browser, editor, manifest status | 
| Main | `main/index.ts` | 1,377 | 22 | 0 | **IPC Hub** — all 50 invoke handlers + window lifecycle | 
| Renderer | `renderer/src/pages/AgentsPage.tsx` | 1,117 | 2 | 1 | Agent CRUD, tools/skills assignment, prompts | 
| Renderer | `renderer/src/pages/ModelsPage.tsx` | 1,077 | 1 | 1 | Provider config, test, "Apply to all agents" | 
| Main | `main/config.ts` | 802 | 1 | 4 | Default agents, migrations, config normalization | 
| Main | `main/starwire.ts` | 775 | 5 | 2 | Event bus / telemetry wire | 
| Main | `main/providers/openaiCompat.ts` | 653 | 1 | 2 | OpenAI-compatible streaming (Unsloth, Gemini, OpenRouter, etc.) | 
| Renderer | `renderer/src/store/runStore.ts` | 601 | 0 | 6 | Active run state, streaming chunks, `pendingApprovals`, `lastError` | 
| Renderer | `renderer/src/components/Office3DModal.tsx` | 579 | 2 | 0 | **Orphan / Dead Code** — 0 imports anywhere in `src/` | 
| Main | `main/founder.ts` | 572 | 6 | 1 | Company / founder bootstrap logic | 

**Top Fan-In Hubs (change with care)**: `appStore.ts` (11), `main/store.ts` (10), `tools/types.ts` (9), `providers/types.ts` (8), `shared/types.ts` (7), `shared/contracts.ts` (7), `tools/files.ts` (6), `tools/net.ts` (6), `runStore.ts` (6).

## 3. Architectural Hotspots & Bug Traps Caught

1. **Silent Approval Modal Stall (`App.tsx:166-171`)**:

   * `onClose={() => setSelectedApproval(null)}` hides the modal without denying or dismissing the pending approval in `runStore.pendingApprovals`.

   * The agent stays frozen showing `ينتظر موافقتك!` until the window blurs & refocuses (`onFocus` → `hydratePendingApprovals()`).

   * **Fix**: When `pendingApprovals.length > 0 && !selectedApproval`, render a persistent floating banner/button ("1 موافقة معلّقة — افتح") or auto-reopen when clicking the waiting agent bubble (`window.dispatchEvent(new Event('sweet:open-approval'))`).

2. **God Module Blast Radius (`main/engine.ts` — 3,113 LOC)**:

   * Tool execution, approval policy (`needsScriptApproval`, `autoTrustedSkill`), CEO delegation (`delegate_task`), and `verifyClaimedDeliverables` are all entangled in one file.

   * **Recommended Split**: Extract `main/engine/approvals.ts`, `main/engine/verifier.ts`, and `main/engine/delegation.ts` behind pure unit-testable functions (keeping zero IPC changes).

3. **Runtime / File-Cache Coupling (`config.json` vs `SKILL.md` vs `skill-manifests/`)**:

   * `engine.ts` auto-approves `run_skill_script` in `autopilot` **only** when `verifySkillManifest(skillDir, resolvedId).ok === true`.

   * Any skill whose scripts live in a *sibling* skill (`goharyai-motion` → `goharyai-core`) must explicitly instruct the agent to call `run_skill_script(skillName="goharyai-core", ...)`.

4. **Windows Child Process Env Allowlist (`main/security.ts` → `tools/skills.ts` & `tools/terminal.ts`)**:

   * `buildAllowlistedScriptEnv` strips any env var not in `RUNTIME_EXTRA_ENV_ALLOWLIST`. Always verify new env flags (`PYTHONUTF8`, `PYTHONIOENCODING`, `JOBS`) exist in `security.ts` before passing them.

5. **Dead Module (`Office3DModal.tsx` — 579 LOC, `in=0`)**:

   * Never imported anywhere; candidate for safe archival/removal during cleanup.

## 4. Recommended Next Steps (In Priority Order)

1. **Test live end-to-end video generation** with the applied `sweet-office-live-fixes.zip` (using `goharyai-core` no-voice or Edge TTS mode) and commit the clean state to GitHub (`1-SweeT-1/SweeT_Office-public`).

2. **Fix the `App.tsx` Approval Banner** (10-line surgical fix so a dismissed modal can never leave an agent silently stuck).

3. **Optional `soundfile` install** (`pip install soundfile`) if you want `goharyai-core` background music & SFX synthesis.

4. **Optional `engine.ts` modularization** (using Codex / Antigravity with this blueprint in `docs/ARCHITECTURE_GRAPH.md`) once live workflows are stable.