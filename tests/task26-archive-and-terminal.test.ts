import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  scanSkills,
  listArchivedSkills,
  restoreArchivedSkill,
} from '../src/main/skills';
import { writeSkillManifest, verifySkillManifest } from '../src/main/tools/skills';
import {
  runCommand,
  classifyRunCommandRisk,
  capCommandOutput,
} from '../src/main/tools/terminal';
import { buildToolDefinitions, executeToolCallForTest, respondApproval } from '../src/main/engine';
import { getStarterData } from '../src/main/config';
import { RUN_COMMAND_MAX_OUTPUT_CHARS } from '../src/shared/contracts';

describe('Task 26: Organized Skill Archive & Workspace-Scoped run_command Tool', () => {
  const tempDirs: string[] = [];
  let prevDataDir: string | undefined;

  beforeEach(() => {
    prevDataDir = process.env.SWEET_DATA_DIR;
  });

  afterEach(() => {
    if (prevDataDir === undefined) delete process.env.SWEET_DATA_DIR;
    else process.env.SWEET_DATA_DIR = prevDataDir;
    for (const d of tempDirs) {
      rmSync(d, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it('scanSkills ignores _archive & _runtime while listArchivedSkills and restoreArchivedSkill manage groups and items cleanly', () => {
    const root = mkdtempSync(join(tmpdir(), 'sweet-archive-'));
    tempDirs.push(root);
    process.env.SWEET_DATA_DIR = root;

    const skillsDir = join(root, 'skills');
    const activeSkill = join(skillsDir, 'hyperframes');
    const archGroup = join(skillsDir, '_archive', 'cli-anything');
    const archSkill1 = join(archGroup, 'cli-anything-gimp');
    const archSkill2 = join(archGroup, 'cli-anything-obs');
    const hiddenArchiveDirect = join(skillsDir, '_archive');

    mkdirSync(activeSkill, { recursive: true });
    mkdirSync(archSkill1, { recursive: true });
    mkdirSync(archSkill2, { recursive: true });
    writeFileSync(join(activeSkill, 'SKILL.md'), '---\nname: hyperframes\ndescription: HTML video\n---\n');
    writeFileSync(join(hiddenArchiveDirect, 'SKILL.md'), '---\nname: _archive\ndescription: Should be ignored\n---\n');
    writeFileSync(join(archSkill1, 'SKILL.md'), '---\nname: cli-anything-gimp\ndescription: GIMP CLI\n---\n');
    writeFileSync(join(archSkill2, 'SKILL.md'), '---\nname: cli-anything-obs\ndescription: OBS CLI\n---\n');

    const active = scanSkills(skillsDir);
    expect(active.map((s) => s.name)).toEqual(['hyperframes']);

    const groups = listArchivedSkills(skillsDir);
    expect(groups.length).toBe(1);
    expect(groups[0].group).toBe('cli-anything');
    expect(groups[0].skills.map((s) => s.dirName)).toEqual(['cli-anything-gimp', 'cli-anything-obs']);

    const one = restoreArchivedSkill(skillsDir, 'cli-anything-gimp', 'cli-anything', (dir, id) => {
      writeSkillManifest(dir, id);
    });
    expect(one.ok).toBe(true);
    expect(one.restored).toEqual(['cli-anything-gimp']);
    expect(existsSync(join(skillsDir, 'cli-anything-gimp', 'SKILL.md'))).toBe(true);
    expect(verifySkillManifest(join(skillsDir, 'cli-anything-gimp'), 'cli-anything-gimp').ok).toBe(true);

    const rest = restoreArchivedSkill(skillsDir, 'cli-anything', '__group__', (dir, id) => {
      writeSkillManifest(dir, id);
    });
    expect(rest.ok).toBe(true);
    expect(rest.restored).toEqual(['cli-anything-obs']);
    expect(scanSkills(skillsDir).map((s) => s.name).sort()).toEqual([
      'cli-anything-gimp',
      'cli-anything-obs',
      'hyperframes',
    ]);
  });

  it('classifies commands accurately across blocked, safe, and approval tiers', () => {
    expect(classifyRunCommandRisk('npm test').risk).toBe('safe');
    expect(classifyRunCommandRisk('npm run typecheck').risk).toBe('safe');
    expect(classifyRunCommandRisk('npx vitest run tests/a.test.ts').risk).toBe('safe');
    expect(classifyRunCommandRisk('git status').risk).toBe('safe');
    expect(classifyRunCommandRisk('git diff src/index.ts').risk).toBe('safe');

    // Chained or mutating/install commands require approval
    expect(classifyRunCommandRisk('npm install lodash').risk).toBe('approval');
    expect(classifyRunCommandRisk('git commit -m "wip"').risk).toBe('approval');
    expect(classifyRunCommandRisk('npm test && echo pwn').risk).toBe('approval');

    // Destructive/system commands are hard-blocked
    expect(classifyRunCommandRisk('format D:').risk).toBe('blocked');
    expect(classifyRunCommandRisk('rm -rf /').risk).toBe('blocked');
    expect(classifyRunCommandRisk('del /s /q C:\\Windows\\System32\\*').risk).toBe('blocked');
    expect(classifyRunCommandRisk('reg delete HKLM\\Software\\Test').risk).toBe('blocked');
    expect(classifyRunCommandRisk('ls ../../etc').risk).toBe('blocked');
  });

  it('enforces workspace confinement, head+tail 20k output truncation, and timeout termination', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sweet-term-'));
    tempDirs.push(root);
    process.env.SWEET_DATA_DIR = root;

    const ws = join(root, 'workspace');
    mkdirSync(join(ws, 'sub'), { recursive: true });

    // Workspace escape rejected
    const esc = await runCommand({ command: 'node --version', cwd: '../outside' }, ws);
    expect(esc.success).toBe(false);
    expect(esc.error).toMatch(/escap|outside|invalid|traversal/i);

    // Hard-blocked command rejected cleanly without running
    const blocked = await runCommand({ command: 'rm -rf /' }, ws);
    expect(blocked.success).toBe(false);
    expect(blocked.error).toContain('Blocked unsafe command');

    // Safe command inside workspace subdir succeeds
    const ok = await runCommand({ command: 'node --version', cwd: 'sub' }, ws);
    expect(ok.success).toBe(true);
    expect((ok.data as any).output).toMatch(/^v\d+/);

    // Head + tail truncation preserves end errors within RUN_COMMAND_MAX_OUTPUT_CHARS
    const longErr = `${'HEAD_START '.repeat(1200)}\n${'MID '.repeat(5000)}\nFINAL_ERROR_LINE_999`;
    const capped = capCommandOutput(longErr);
    expect(capped.length).toBeLessThanOrEqual(RUN_COMMAND_MAX_OUTPUT_CHARS);
    expect(capped).toContain('HEAD_START');
    expect(capped).toContain('FINAL_ERROR_LINE_999');

    // Timeout kills running child process cleanly
    const timed = await runCommand(
      { command: 'node -e "setTimeout(() => {}, 15000)"', timeoutMs: 1000 },
      ws
    );
    expect(timed.success).toBe(false);
    expect((timed.data as any).timedOut).toBe(true);
    expect(timed.error).toContain('timed out');
  });

  it('wires run_command for engineer in engine & migration without altering 17 base tools for empty-tool agents', async () => {
    const starter = getStarterData();
    const engineer = starter.agents.find((a) => a.id === 'engineer');
    expect(engineer).toBeDefined();

    const engDefs = buildToolDefinitions(engineer, { settings: {} });
    expect(engDefs['run_command']).toBeDefined();

    const emptyDefs = buildToolDefinitions({ id: 'a1', tools: [] }, { settings: {} });
    expect(emptyDefs['run_command']).toBeUndefined();
    expect(Object.keys(emptyDefs).length).toBe(17);

    const root = mkdtempSync(join(tmpdir(), 'sweet-eng-cmd-'));
    tempDirs.push(root);
    process.env.SWEET_DATA_DIR = root;
    const ws = join(root, 'workspace');
    mkdirSync(ws, { recursive: true });

    let approvalsRequested = 0;
    const approvalIds: string[] = [];
    const mockHost = {
      emit: (_ev: string, data: any) => {
        if (_ev === 'approval' && data?.id) {
          approvalsRequested++;
          approvalIds.push(data.id);
          setTimeout(() => respondApproval(data.id, 'deny'), 10);
        }
      },
      getState: () => ({ settings: { workspaceDir: ws } }),
    };

    // Safe read-only verification command executes without prompting approval
    const safeOut = await executeToolCallForTest(
      {
        id: 'c1',
        type: 'function',
        function: { name: 'run_command', arguments: JSON.stringify({ command: 'node --version' }) },
      },
      {
        runId: 'run-term-1',
        agentId: 'engineer',
        companyId: 'main',
        state: { settings: { workspaceDir: ws } },
        host: mockHost as any,
        secrets: [],
      }
    );
    expect(safeOut.ok).toBe(true);
    expect(approvalsRequested).toBe(0);
    expect(safeOut.output).toMatch(/v\d+/);

    // Mutating / install / script commands require approval modal
    const deniedOut = await executeToolCallForTest(
      {
        id: 'c2',
        type: 'function',
        function: { name: 'run_command', arguments: JSON.stringify({ command: 'npm install left-pad' }) },
      },
      {
        runId: 'run-term-1',
        agentId: 'engineer',
        companyId: 'main',
        state: { settings: { workspaceDir: ws } },
        host: mockHost as any,
        secrets: [],
      }
    );
    expect(approvalsRequested).toBe(1);
    expect(approvalIds.length).toBe(1);
    expect(deniedOut.ok).toBe(false);
    expect(deniedOut.output).toContain('User denied tool execution');
  });
});
