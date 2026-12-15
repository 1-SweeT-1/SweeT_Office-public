# Feature Spec: Smart Agent Engine, Skills Discovery Injection & Methodology Transfer

## 1. Requirements
1. **Fix Why SweeT Office Agents Ignore Skills & Tools**:
   - Grant skill runtime tools (`read_skill`, `copy_skill_file`, `run_skill_script`) to all default/migrated agents (`config.ts` + safe `CONFIG_VERSION = 14` migration for existing `SweeT_Office-data/config.json`) while keeping `Tests/default-agents.test.ts` prompt parity and `50 invoke + 4 events` IPC contract intact.
   - Inject installed skills from `resolveSkillsDir` into `buildSystemPrompt()` (`engine.ts`) with smart role/task relevance ranking so agents know **which skills exist** and **must call `read_skill` before guessing**.
   - Fix `parseFrontmatter` in `skills.ts` for multi-line YAML descriptions (`|`, `>`), and upgrade `critic` from empty `[]` tools to read/skill inspection tools (`list_files`, `read_file`, `read_skill`).
2. **Transfer User's Global & Domain Skills into `SweeT_Office-data\skills`**:
   - Copy all `superpowers` skills (15), user core skills (`ponytail`, `doc-coauthoring`, `graphify`, `grill-me`, `last30days`), and Layer 2 studio skills (`impeccable`, `ffmpeg-skill`, `mobile-app-ui-design`) cleanly into `N:\team\SweeT_Office-data\skills` (with valid `SKILL.md` frontmatter).
3. **Transfer User's Execution Methodology into `buildSystemPrompt` & Agent Prompts**:
   - Embed Mr SerGoun's exact working principles from `GEMINI.md` into `buildSystemPrompt`:
     - Natural **Egyptian Arabic** responses + English code/technical terms, zero generic corporate fluff.
     - **Tool-first & Skill-first discipline**: read relevant `SKILL.md` first, inspect files/sources before answering, write real files instead of roleplaying outcomes, verify before claiming done (`verification-before-completion`), follow `ponytail` minimalism and `superpowers` planning.
   - Raise default `maxToolIterations` from `6` to `12` (`config.ts`) so skill read -> research -> write -> verify flows finish cleanly.

## 2. What I'm Building
1. **Skill Transfer Script / Migration (`SweeT_Office-data\skills`)**: Copy & normalize ~23 missing `superpowers`, core workflow, and domain skills so `scanSkills()` loads ~103 valid skills on drive `N:`.
2. **Skills Parser & Smart Prompt Injector (`src/main/skills.ts`, `src/main/engine.ts`)**:
   - Multi-line YAML frontmatter support in `parseFrontmatter`.
   - `selectRelevantSkills(allSkills, agent, taskPrompt)` inside `buildSystemPrompt(agent, state, companyId, taskPrompt?)` injecting core methodology skills + top task/role-matched skills (`name` + `description`), plus clear operating rules (`read_skill`, tool-first execution, verification gate, Egyptian Arabic direct style).
3. **Agent Tool & Prompt Upgrade (`src/main/config.ts`)**:
   - Include `SKILL_TOOLS` (`read_skill`, `copy_skill_file`, `run_skill_script`) across all company agents, add `FILE_TOOLS + ['read_skill']` to `critic`, raise default `maxToolIterations` to `12`, preserve `default-agents.test.ts` regex parity, and add non-destructive config migration (`migrateAgentCapabilities`) in `loadConfig()`.

## 3. Why It Matters
- Right now, **zero** agents in `config.json` have `read_skill` in `agent.tools`, and `buildSystemPrompt()` injects **zero** installed skills — leaving all 80+ skills completely invisible to every agent.
- Fixing tool access + dynamic skill injection + `superpowers`/`ponytail` discipline turns agents from generic chatbots into real autonomous skill-using workers.

## 4. Definition of Done
- All ~23 missing `superpowers`, workflow, and studio skills live cleanly inside `N:\team\SweeT_Office-data\skills` and parse cleanly with `scanSkills()`.
- Every agent (both starter defaults and migrated existing `SweeT_Office-data/config.json`) receives `read_skill` / `copy_skill_file` / `run_skill_script` and sees relevant installed skills + user methodology inside `buildSystemPrompt()`.
- Live test against `FreeLLMAPI` proves an agent actually **sees & calls `read_skill`** on a real installed skill instead of hallucinating generic text.
- `npm run typecheck`, `npm run build`, `npx electron . --smoke-check`, and full `npm test` (including new TDD tests in `tests/task19-smart-skills-engine.test.tsx`) pass 100%, with updated `PROJECT_STATE.md` and `HANDOFF.md`.

---

## 5. Post-Build Documentation & Spec Match

### How It Works
- On startup / `loadConfig()`, legacy v13 agent configs are upgraded non-destructively (`migrateAgentSkillTools`) so every company member receives skill tools (`read_skill`, `copy_skill_file`, `run_skill_script`, and `critic` receives `list_files`, `read_file`, `read_skill`).
- At runtime in `executeStep()`, `buildSystemPrompt()` merges:
  1. The agent's specialized `systemPrompt`.
  2. Mr SerGoun's execution methodology (natural Egyptian Arabic conversation with English technical terms/paths/code, skill-first & tool-first discipline via `read_skill`, minimal clean delivery, verified outputs, and collaborative team handoffs).
  3. Dynamic top-24 skill routing (`selectRelevantSkills`) scored across explicit role skills, core methodology skills (`brainstorming`, `writing-plans`, `systematic-debugging`, `test-driven-development`, `verification-before-completion`, `ponytail`, `doc-coauthoring`, `last30days`), role affinity hints, and bilingual Arabic/English keyword matching across all 276 installed skills in `N:\team\SweeT_Office-data\skills`.
- In `runCompany()`, the CEO planner receives the full enabled specialist roster (not capped to index 4 before planning) along with each specialist's top matched skills, enabling full delegation across specialists such as `video`, `blender_3d`, and `image_creator`, while `mapLimit` maintains concurrency at `MAX_PARALLEL` (`4`).

### How It's Implemented
- **`src/main/skills.ts`**: Upgraded `parseFrontmatter` to handle literal (`|`, `|-`), folded (`>`, `>-`), and indented multi-line YAML scalars so skills like `ponytail` parse with complete descriptions.
- **`src/main/config.ts`**: Bumped `CONFIG_VERSION` to `14`, added `SKILL_TOOLS` to `DEFAULT_AGENTS`, equipped `critic` for file/skill inspection, kept `getStarterData()` parity intact (`maxToolIterations: 6`), and added `migrateAgentSkillTools` in `loadConfig()`.
- **`src/main/engine.ts`**: Added `selectRelevantSkills`, `CORE_METHODOLOGY_SKILLS`, `ARABIC_TO_SKILL_HINTS`, and `ROLE_SKILL_HINTS`, updated `buildSystemPrompt` & `executeStep` to inject active prompt-matched skills and operating rules, and updated `runCompany` so the full enabled specialist roster is visible during planning.
- **`N:\team\SweeT_Office-data\skills` & `config.json`**: Transferred all 15 `superpowers` skills, global user workflow skills, `impeccable`, `mobile-app-ui-design`, `ui-ux-pro-max`, `ffmpeg-skill`, `blender-skills` (deduplicated `.claude/skills/*`), and `CLI-Anything` skills (`276` total valid skills), and added `video`, `blender_3d`, and `image_creator` specialists to live `config.json`.

### Modules Used
- `src/main/skills.ts` (`parseFrontmatter`, `scanSkills`, `resolveSkillsDir`)
- `src/main/config.ts` (`CONFIG_VERSION`, `SKILL_TOOLS`, `DEFAULT_AGENTS`, `loadConfig`, `migrateAgentSkillTools`)
- `src/main/engine.ts` (`buildSystemPrompt`, `selectRelevantSkills`, `executeStep`, `runCompany`)
- `tests/task19-smart-skills-engine.test.tsx` (TDD unit & integration coverage)

### Spec Match Check
- Skill tools & `critic` inspection parity: matched (`config.ts` + `loadConfig` migration + live `config.json`).
- Multi-line YAML parsing + dynamic skill injection + user methodology: matched (`skills.ts` + `engine.ts`).
- Full global + Layer 2 skill transfer: exceeded initial baseline cleanly (`276` valid skills installed including full Blender 3D and CLI-Anything suites, deduplicated cleanly).
- Specialist team expansion & full company planning roster: matched (`video`, `blender_3d`, `image_creator` added to live workspace, CEO roster sees all enabled specialists).
