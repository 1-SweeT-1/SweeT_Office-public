# Feature Spec: Pixel-Art Office Map, Multi-Directional Sprites & Character Studio

## 1. Requirements
1. **Rich Pixel-Art Floorplan + Wall-Safe A\* Pathfinding (`Office3DModal.tsx`)**:
   - Bundle the custom 2.5D Pixel-Art office floorplan offline inside `src/renderer/src/assets/` (`img-src 'self' data:` CSP compliant).
   - Route all walking agents using A\* navigation over a collision grid matching walls, glass partitions, desks, and the conference table — **zero wall-clipping**.
   - Keep animations calm and realistic: **zero continuous idle bounce loops**; characters sit grounded at desks, walk smoothly through open doorways, and align onto chairs.
2. **4-Directional Character Sprites (`front`, `back`, `side`)**:
   - Render distinct **`front`** (facing down/viewer), **`back`** (facing up/monitors when seated on bottom desks or walking north), and **`side`** (walking left/right with directional mirror & stride).
   - Map real-time agent activity (`idle`, `typing`, `reading/searching`, `meeting`, `awaiting`) + live tool status bubbles (`onRunEvent` steps).
3. **Unlimited Dynamic Agent Capacity (`any N agents`)**:
   - Support 6, 8, 10, 15, or any number of company agents by dynamically allocating primary workstations first, then conference/lounge seats and overflow hot-desk slots cleanly without overlap or dropping agents.
4. **Pre-Creation Character Customization & AI Designer Using Connected Provider/Model (`AgentsPage.tsx` + Character Studio)**:
   - Allow customizing any agent's appearance **before saving/creating** (and when editing existing agents) via `Agent.appearance` persisted through existing `saveAgent` IPC (`50 invoke + 4 events` contract unchanged).
   - Connect the **"ChatGPT-style" Character Designer** directly to the app's **configured AI Providers & user-selected Model** (passing prompt + optional uploaded reference image via existing `benchAgent` passthrough `agentId: '__character_designer__'`, zero new IPC channels!) with instant local canvas palette fallback.
   - Show live previews of **all 3 directional views (`Front`, `Back`, `Side`)**, allow conversational refinement, and require explicit **`موافق` (Approve)** before applying the 3-pose sprite set onto the agent.
5. **Space-Optimized Office + Chat Split (`OfficePage.tsx`)**:
   - Default **`74%`** Studio / **`26%`** compact collapsible Chat Drawer (`minmax(280px, 1fr)`), auto-expanding chat when clicking any character on the map.

## 2. What I'm Building
1. **Asset & Office Map Engine (`src/renderer/src/assets/office-floorplan.jpg`, `src/renderer/src/components/officePathfinding.ts`, `Office3DModal.tsx`)**:
   - Offline pixel-art office floorplan + A\* doorway pathfinder + unlimited seat/slot allocator + live wall telemetry screen overlay.
2. **3-Pose Directional Sprite Renderer & Pixel Synthesizer (`src/renderer/src/components/characterSprites.ts`)**:
   - Crisp pixel-art sprite renderer supporting **Front**, **Back**, and **Side** (mirrored left/right) for both parametric traits (hair, skin, shirt, jacket, glasses/headset/cap) AND custom generated `front/back/side` sprite frames (`customSprites` data URLs or pixel grids).
   - Reference-image analyzer + conversational trait parser (`referenceTo3Poses`) that extracts hair/outfit/skin colors & silhouette from an uploaded photo + Arabic/English chat prompts to preview **Front / Back / Side** animations before user approval.
3. **Character Studio Modal inside `AgentsPage.tsx`**:
   - Integrated directly into the `+ New Agent` / `Edit Agent` flow so every new agent is customized **before creation** — either manually via visual swatches/traits OR via the conversational Reference Designer with explicit **Approve 3 Views** confirmation.
4. **Compact Split & Run Event Polish (`OfficePage.tsx`)**:
   - `74%` default canvas split (`expand 100%` toggle + auto-open on agent click) and live tool/step status bubbles.

## 3. Why It Matters
- Delivers the visual craft and spatial clarity of the video reference (`knZuRQi2Gag`) completely offline inside Electron with zero heavy game-engine bloat.
- Solves unrealistic wall-clipping, repetitive idle loops, 6-agent cap, and static front-only characters while empowering the user to design bespoke 3-view pixel characters from reference images before adding agents.

## 4. Definition of Done
- Custom pixel floorplan bundled offline in `src/renderer/src/assets/` and rendered inside `Office3DModal.tsx` with A\* doorway routing (zero wall clipping), calm idle posture, and `74%` / `26%` split in `OfficePage.tsx`.
- All agents walk & sit with **Front**, **Back**, and **Side** directional poses, scaling cleanly to **any agent count** (verified with 1, 6, 10, and 15+ agents in tests).
- `AgentsPage.tsx` lets users customize appearance & use the Reference Image + Chat Designer to preview and approve **Front / Back / Side** poses before saving an agent.
- `npm run typecheck`, `npm run build`, `npx electron . --smoke-check` (`51 invoke`, `consoleErrors: []`), and full `npm test` (including new tests for A\* pathfinding, unlimited seats, 3-pose sprite direction switching, and character studio pre-save approval) pass 100%, plus visual live Electron screenshots verified.

---

## Post-Build Documentation (Spec Match Verified)

### How It Works
- **Pixel-Art Office & A\* Pathfinding**: [Office3DModal.tsx](file:///N:/team/SweeT_Office-public/src/renderer/src/components/Office3DModal.tsx) renders the bundled 2.5D pixel-art floorplan ([office-floorplan.jpg](file:///N:/team/SweeT_Office-public/src/renderer/src/assets/office-floorplan.jpg)), overlays live wall telemetry (`activePrompt`, `totalTokens`), and moves characters exclusively through open doorways via `findOfficePath` in [officePathfinding.ts](file:///N:/team/SweeT_Office-public/src/renderer/src/components/officePathfinding.ts).
- **3-Pose Directional Sprites & Unlimited Agents**: [characterSprites.ts](file:///N:/team/SweeT_Office-public/src/renderer/src/components/characterSprites.ts) renders `front`, `back`, and `left/right side` directional pixel sprites with calm stationary posture (rare blink, zero idle bounce loops). `getAgentSeat(index)` supports any number of agents by assigning primary desks first, lounge/conference chairs next, and structured hot-desks cleanly for overflow agents.
- **Connected AI Character Studio**: [CharacterStudio.tsx](file:///N:/team/SweeT_Office-public/src/renderer/src/components/CharacterStudio.tsx) inside [AgentsPage.tsx](file:///N:/team/SweeT_Office-public/src/renderer/src/pages/AgentsPage.tsx) lets users customize traits or upload a reference image and refine via any configured SweeT Office AI provider/model (`__character_designer__` passthrough in [index.ts](file:///N:/team/SweeT_Office-public/src/main/index.ts)), requiring explicit **Approve** (`synthesizeCustomSpriteUrls`) before attaching `Agent.appearance` via `saveAgent`.

### How It's Implemented & Modules Used
- **Shared / Main**: [types.ts](file:///N:/team/SweeT_Office-public/src/shared/types.ts), [index.ts](file:///N:/team/SweeT_Office-public/src/main/index.ts).
- **Renderer**: [Office3DModal.tsx](file:///N:/team/SweeT_Office-public/src/renderer/src/components/Office3DModal.tsx), [officePathfinding.ts](file:///N:/team/SweeT_Office-public/src/renderer/src/components/officePathfinding.ts), [characterSprites.ts](file:///N:/team/SweeT_Office-public/src/renderer/src/components/characterSprites.ts), [CharacterStudio.tsx](file:///N:/team/SweeT_Office-public/src/renderer/src/components/CharacterStudio.tsx), [AgentsPage.tsx](file:///N:/team/SweeT_Office-public/src/renderer/src/pages/AgentsPage.tsx), [OfficePage.tsx](file:///N:/team/SweeT_Office-public/src/renderer/src/pages/OfficePage.tsx).
- **Tests**: [task17-pixel-office-character-studio.test.tsx](file:///N:/team/SweeT_Office-public/tests/task17-pixel-office-character-studio.test.tsx).
- **Spec Match Check**: Verified — 44/44 test files (303/303 tests), `typecheck`, `build`, and `--smoke-check` (`invokeCount: 51`, `consoleErrors: []`) pass after final edits, and live 1600×900 Electron screenshots verified.
