import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  ALLOWED_SETTINGS_KEY_SET,
  stripToolOutputFence,
  formatToolOutputFence,
  resolveProviderDefaultModel,
} from '../src/shared/contracts';
import { pickAllowedSettings } from '../src/main/security';
import { writeFile } from '../src/main/tools/files';
import { writeSkillManifest, readSkill } from '../src/main/tools/skills';
import { executeToolCallForTest, respondApproval } from '../src/main/engine';

describe('Task 24 Phase 1: Shared Contracts, 3-Tier Approvals, Auto-Mkdir & Clean Error Rendering', () => {
  let tempDir: string;
  let prevDataDir: string | undefined;

  beforeEach(() => {
    prevDataDir = process.env.SWEET_DATA_DIR;
    tempDir = mkdtempSync(join(tmpdir(), 'sweet-t24-p1-'));
    process.env.SWEET_DATA_DIR = tempDir;
  });

  afterEach(() => {
    if (prevDataDir === undefined) delete process.env.SWEET_DATA_DIR;
    else process.env.SWEET_DATA_DIR = prevDataDir;
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('keeps ALLOWED_SETTINGS_KEY_SET synced and retains skillsDir, defaultWorkspace, autoApproveWrites, autoApproveTrustedSkills, maxRunTokens', () => {
    for (const k of ['skillsDir', 'defaultWorkspace', 'autoApproveWrites', 'autoApproveTrustedSkills', 'maxRunTokens']) {
      expect(ALLOWED_SETTINGS_KEY_SET.has(k)).toBe(true);
    }
    const filtered = pickAllowedSettings({
      skillsDir: 'N:/skills',
      defaultWorkspace: 'N:/ws',
      autoApproveWrites: true,
      autoApproveTrustedSkills: true,
      maxRunTokens: 120000,
      apiKey: 'secret-should-drop',
    });
    expect(filtered).toEqual({
      skillsDir: 'N:/skills',
      defaultWorkspace: 'N:/ws',
      autoApproveWrites: true,
      autoApproveTrustedSkills: true,
      maxRunTokens: 120000,
    });
  });

  it('strips <tool_output> fences cleanly via shared helper and resolves provider defaultModel', () => {
    const fenced = formatToolOutputFence('write_file', '9d6cce31', 'ERROR: ENOENT: nested folder');
    expect(stripToolOutputFence(fenced)).toBe('ERROR: ENOENT: nested folder');
    expect(resolveProviderDefaultModel({ defaultModel: 'glm-4.7' })).toBe('glm-4.7');
    expect(resolveProviderDefaultModel({ models: ['gpt-4.1'] })).toBe('gpt-4.1');
  });

  it('writeFile defaults createDirs to true when omitted so nested folders succeed', async () => {
    const ws = join(tempDir, 'workspace');
    mkdirSync(ws, { recursive: true });
    const res = await writeFile({ path: 'footage/01-anime/notes.txt', content: 'scene 1' }, ws);
    expect(res.success).toBe(true);
    expect(existsSync(join(ws, 'footage', '01-anime', 'notes.txt'))).toBe(true);
  });

  it('auto-runs SHA-256 verified skills when autoApproveTrustedSkills=true and persists allow-run during untrusted writes', async () => {
    const ws = join(tempDir, 'workspace');
    const skillsDir = join(tempDir, 'skills');
    const skillDir = join(skillsDir, 'goharyai-demo');
    mkdirSync(ws, { recursive: true });
    mkdirSync(skillDir, { recursive: true });
    writeFileSync(join(skillDir, 'SKILL.md'), '---\nname: Demo Skill\ndescription: Signed skill\n---\nBody', 'utf8');
    writeFileSync(join(skillDir, 'run.js'), 'console.log("trusted-ok");', 'utf8');
    writeSkillManifest(skillDir, 'goharyai-demo');

    // Frontmatter name lookup works via readSkill
    const skillRead = await readSkill({ skillName: 'Demo Skill', filePath: 'SKILL.md' }, ws, skillsDir);
    expect(skillRead.success).toBe(true);

    const approvals: any[] = [];
    const host = {
      emit: (evt: string, data: any) => {
        if (evt === 'approval') {
          approvals.push(data);
          setTimeout(() => void respondApproval(data.id, 'allow-run'), 0);
        }
      },
      getState: () => ({
        settings: {
          workspaceDir: ws,
          skillsDir,
          allowSkillScripts: true,
          autoApproveTrustedSkills: true,
          autoApproveWrites: false,
        },
      }),
    };
    const stepCtx = { hasUntrustedOutput: false };
    const ctx = { runId: 'run-p1-t', agentId: 'ceo', companyId: 'main', state: host.getState(), host, secrets: [], stepCtx };

    // Tier 1: Verified skill runs WITHOUT approval prompt
    const sRes = await executeToolCallForTest(
      { id: 's1', type: 'function', function: { name: 'run_skill_script', arguments: JSON.stringify({ skillName: 'goharyai-demo', scriptName: 'run.js' }) } },
      ctx
    );
    expect(sRes.ok).toBe(true);
    expect(approvals.length).toBe(0);

    // Tier 2: Read untrusted file, then write_file twice -> allow-run granted once during untrusted step prevents 2nd prompt
    writeFileSync(join(ws, 'in.txt'), 'external', 'utf8');
    await executeToolCallForTest(
      { id: 'r1', type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: 'in.txt' }) } },
      ctx
    );
    expect(stepCtx.hasUntrustedOutput).toBe(true);

    const w1 = await executeToolCallForTest(
      { id: 'w1', type: 'function', function: { name: 'write_file', arguments: JSON.stringify({ path: 'out/a.txt', content: '1' }) } },
      ctx
    );
    expect(w1.ok).toBe(true);
    expect(approvals.length).toBe(1);

    const w2 = await executeToolCallForTest(
      { id: 'w2', type: 'function', function: { name: 'write_file', arguments: JSON.stringify({ path: 'out/b.txt', content: '2' }) } },
      ctx
    );
    expect(w2.ok).toBe(true);
    expect(approvals.length).toBe(1);
  });
});
