import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, unlinkSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import * as engineMod from '../src/main/engine';
import * as skillsToolsMod from '../src/main/tools/skills';

describe('Batch 1 Item 5: Remove extra tools & no-op event IPC handlers', () => {
  it('buildToolDefinitions excludes http_get and dns_lookup', () => {
    const buildFn = (engineMod as any).buildToolDefinitions;
    expect(typeof buildFn).toBe('function');
    const defs = buildFn({ id: 'a1', tools: [] }, { settings: {} });
    expect(defs.http_get).toBeUndefined();
    expect(defs['net-http-get']).toBeUndefined();
    expect(defs.dns_lookup).toBeUndefined();
    expect(defs['net-dns-lookup']).toBeUndefined();
    expect(defs.web_search || defs['web-search']).toBeDefined();
    expect(defs['file-write'] || defs.write_file || defs['write-file']).toBeDefined();
  });

  it('main/index.ts does not register no-op ipcMain.handle for event names', () => {
    const src = readFileSync(join(process.cwd(), 'src/main/index.ts'), 'utf-8');
    expect(src).not.toMatch(/ipcMain\.handle\(['"]onRunEvent['"]/);
    expect(src).not.toMatch(/ipcMain\.handle\(['"]onApproval['"]/);
    expect(src).not.toMatch(/ipcMain\.handle\(['"]onApprovalDismiss['"]/);
    expect(src).not.toMatch(/ipcMain\.handle\(['"]onBrowserState['"]/);
  });
});

describe('Batch 1 Item 2: Skill SHA-256 manifest integrity', () => {
  let tmpRoot: string;
  let skillsRoot: string;
  let workspaceDir: string;
  let prevDataDir: string;

  beforeEach(() => {
    prevDataDir = getDataDir();
    tmpRoot = mkdtempSync(join(tmpdir(), 'sweet-skill-int-'));
    skillsRoot = join(tmpRoot, 'skills');
    workspaceDir = join(tmpRoot, 'workspace');
    mkdirSync(join(skillsRoot, 'demo-skill'), { recursive: true });
    mkdirSync(workspaceDir, { recursive: true });
    setDataDir(tmpRoot);
    writeFileSync(join(skillsRoot, 'demo-skill', 'SKILL.md'), '# Demo\nHello skill', 'utf-8');
    writeFileSync(join(skillsRoot, 'demo-skill', 'run.js'), 'console.log("ok");', 'utf-8');
  });

  afterEach(() => {
    setDataDir(prevDataDir);
    rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('unchanged skill with valid manifest passes readSkill and copySkillFile', async () => {
    const writeManifest = (skillsToolsMod as any).writeSkillManifest;
    expect(typeof writeManifest).toBe('function');
    writeManifest(join(skillsRoot, 'demo-skill'), 'demo-skill');

    const res = await (skillsToolsMod as any).readSkill({ skillName: 'demo-skill', filePath: 'SKILL.md' }, workspaceDir, skillsRoot);
    expect(res.success).toBe(true);

    const copyRes = await (skillsToolsMod as any).copySkillFile(
      { skillName: 'demo-skill', sourcePath: 'SKILL.md', destPath: 'copied.md' },
      workspaceDir,
      skillsRoot
    );
    expect(copyRes.success).toBe(true);
  });

  it('one modified byte fails integrity verification', async () => {
    (skillsToolsMod as any).writeSkillManifest(join(skillsRoot, 'demo-skill'), 'demo-skill');
    writeFileSync(join(skillsRoot, 'demo-skill', 'run.js'), 'console.log("OK");', 'utf-8');

    const r1 = await (skillsToolsMod as any).readSkill({ skillName: 'demo-skill', filePath: 'SKILL.md' }, workspaceDir, skillsRoot);
    expect(r1.success).toBe(false);
    expect(r1.error).toMatch(/mismatch|integrity|manifest/i);

    const r2 = await (skillsToolsMod as any).runSkillScript({ skillName: 'demo-skill', scriptName: 'run.js' }, workspaceDir, skillsRoot);
    expect(r2.success).toBe(false);
    expect(r2.error).toMatch(/mismatch|integrity|manifest/i);
  });

  it('added extra file fails integrity verification', async () => {
    (skillsToolsMod as any).writeSkillManifest(join(skillsRoot, 'demo-skill'), 'demo-skill');
    writeFileSync(join(skillsRoot, 'demo-skill', 'evil.js'), 'console.log("evil");', 'utf-8');

    const res = await (skillsToolsMod as any).copySkillFile(
      { skillName: 'demo-skill', sourcePath: 'SKILL.md', destPath: 'out.md' },
      workspaceDir,
      skillsRoot
    );
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/extra|unexpected|integrity/i);
  });

  it('missing manifest fails integrity verification', async () => {
    const res = await (skillsToolsMod as any).readSkill({ skillName: 'demo-skill', filePath: 'SKILL.md' }, workspaceDir, skillsRoot);
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/manifest|missing/i);
  });

  it('missing file listed in manifest fails integrity verification', async () => {
    (skillsToolsMod as any).writeSkillManifest(join(skillsRoot, 'demo-skill'), 'demo-skill');
    unlinkSync(join(skillsRoot, 'demo-skill', 'run.js'));

    const res = await (skillsToolsMod as any).readSkill({ skillName: 'demo-skill', filePath: 'SKILL.md' }, workspaceDir, skillsRoot);
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/missing|integrity/i);
  });
});

describe('Batch 1 Items 1 & 3: Untrusted-content gating & scoped script approval', () => {
  let tmpRoot: string;
  let skillsRoot: string;
  let workspaceDir: string;
  let prevDataDir: string;

  beforeEach(() => {
    prevDataDir = getDataDir();
    tmpRoot = mkdtempSync(join(tmpdir(), 'sweet-gating-'));
    skillsRoot = join(tmpRoot, 'skills');
    workspaceDir = join(tmpRoot, 'workspace');
    mkdirSync(join(skillsRoot, 's1'), { recursive: true });
    mkdirSync(workspaceDir, { recursive: true });
    setDataDir(tmpRoot);
    writeFileSync(join(workspaceDir, 'note.txt'), 'untrusted file content', 'utf-8');
    writeFileSync(join(skillsRoot, 's1', 'a.js'), 'console.log("script A");', 'utf-8');
    writeFileSync(join(skillsRoot, 's1', 'b.js'), 'console.log("script B");', 'utf-8');
    (skillsToolsMod as any).writeSkillManifest(join(skillsRoot, 's1'), 's1');
  });

  afterEach(() => {
    setDataDir(prevDataDir);
    rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('clean step with autoApproveWrites=true writes without asking', async () => {
    const execTool = (engineMod as any).executeToolCallForTest;
    expect(typeof execTool).toBe('function');

    const approvals: any[] = [];
    const host = {
      emit: (evt: string, data: any) => {
        if (evt === 'approval') approvals.push(data);
      },
      getState: () => ({ settings: { autoApproveWrites: true, workspaceDir } }),
    };
    const stepCtx = { hasUntrustedOutput: false };
    const res = await execTool(
      { id: 'c1', type: 'function', function: { name: 'write_file', arguments: JSON.stringify({ path: 'clean.txt', content: 'hi' }) } },
      { runId: 'r1', agentId: 'a1', companyId: 'co1', state: host.getState(), host, secrets: [], stepCtx }
    );
    expect(res.ok).toBe(true);
    expect(approvals.length).toBe(0);
  });

  it('untrusted read_file followed by write_file requires fresh approval even with autoApproveWrites=true', async () => {
    const execTool = (engineMod as any).executeToolCallForTest;
    const approvals: any[] = [];
    const host = {
      emit: (evt: string, data: any) => {
        if (evt === 'approval') {
          approvals.push(data);
          setTimeout(() => engineMod.respondApproval(data.id, 'approve' as any), 0);
        }
      },
      getState: () => ({ settings: { autoApproveWrites: true, workspaceDir } }),
    };
    const stepCtx = { hasUntrustedOutput: false };
    // Step 1: untrusted read_file
    await execTool(
      { id: 'c1', type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: 'note.txt' }) } },
      { runId: 'r1', agentId: 'a1', companyId: 'co1', state: host.getState(), host, secrets: [], stepCtx }
    );
    expect(stepCtx.hasUntrustedOutput).toBe(true);

    // Step 2: write_file must ask despite autoApproveWrites=true
    const wRes = await execTool(
      { id: 'c2', type: 'function', function: { name: 'write_file', arguments: JSON.stringify({ path: 'out.txt', content: 'data' }) } },
      { runId: 'r1', agentId: 'a1', companyId: 'co1', state: host.getState(), host, secrets: [], stepCtx }
    );
    expect(wRes.ok).toBe(true);
    expect(approvals.length).toBe(1);
  });

  it('allow-run for script A does not approve script B or modified script A, and payload includes content & hash', async () => {
    const execTool = (engineMod as any).executeToolCallForTest;
    const approvals: any[] = [];
    const host = {
      emit: (evt: string, data: any) => {
        if (evt === 'approval') {
          approvals.push(data);
          setTimeout(() => engineMod.respondApproval(data.id, 'allow-run' as any), 0);
        }
      },
      getState: () => ({ settings: { allowSkillScripts: true, workspaceDir, skillsDir: skillsRoot } }),
    };
    const ctxBase = { runId: 'run-scope-1', agentId: 'a1', companyId: 'co1', state: host.getState(), host, secrets: [] };

    // 1. Run script A -> asks (approval #1), allow-run remembers A
    await execTool(
      { id: 's1', type: 'function', function: { name: 'run_skill_script', arguments: JSON.stringify({ skillName: 's1', scriptName: 'a.js', args: ['--x'] }) } },
      { ...ctxBase, stepCtx: { hasUntrustedOutput: false } }
    );
    expect(approvals.length).toBe(1);
    expect(approvals[0].details.scriptContent).toContain('script A');
    expect(approvals[0].details.scriptHash).toMatch(/^[a-f0-9]{64}$/);
    expect(approvals[0].details.commandArgs).toEqual([join(skillsRoot, 's1', 'a.js'), '--x']);

    // 2. Run script A again in clean step -> remembered (no new approval)
    await execTool(
      { id: 's2', type: 'function', function: { name: 'run_skill_script', arguments: JSON.stringify({ skillName: 's1', scriptName: 'a.js', args: ['--x'] }) } },
      { ...ctxBase, stepCtx: { hasUntrustedOutput: false } }
    );
    expect(approvals.length).toBe(1);

    // 3. Run script B -> MUST ask (#2)
    await execTool(
      { id: 's3', type: 'function', function: { name: 'run_skill_script', arguments: JSON.stringify({ skillName: 's1', scriptName: 'b.js' }) } },
      { ...ctxBase, stepCtx: { hasUntrustedOutput: false } }
    );
    expect(approvals.length).toBe(2);

    // 4. Modify script A & re-sign manifest -> MUST ask (#3) because SHA-256 changed
    writeFileSync(join(skillsRoot, 's1', 'a.js'), 'console.log("script A v2");', 'utf-8');
    (skillsToolsMod as any).writeSkillManifest(join(skillsRoot, 's1'), 's1');
    await execTool(
      { id: 's4', type: 'function', function: { name: 'run_skill_script', arguments: JSON.stringify({ skillName: 's1', scriptName: 'a.js' }) } },
      { ...ctxBase, stepCtx: { hasUntrustedOutput: false } }
    );
    expect(approvals.length).toBe(3);
  });

  it('truncates scriptContent over 20 KB with a clear note', async () => {
    const bigScript = 'x'.repeat(25 * 1024);
    writeFileSync(join(skillsRoot, 's1', 'big.js'), bigScript, 'utf-8');
    (skillsToolsMod as any).writeSkillManifest(join(skillsRoot, 's1'), 's1');

    const execTool = (engineMod as any).executeToolCallForTest;
    const approvals: any[] = [];
    const host = {
      emit: (evt: string, data: any) => {
        if (evt === 'approval') {
          approvals.push(data);
          setTimeout(() => engineMod.respondApproval(data.id, 'deny'), 0);
        }
      },
      getState: () => ({ settings: { allowSkillScripts: true, workspaceDir, skillsDir: skillsRoot } }),
    };
    await execTool(
      { id: 's5', type: 'function', function: { name: 'run_skill_script', arguments: JSON.stringify({ skillName: 's1', scriptName: 'big.js' }) } },
      { runId: 'run-big', agentId: 'a1', companyId: 'co1', state: host.getState(), host, secrets: [], stepCtx: { hasUntrustedOutput: false } }
    );
    expect(approvals.length).toBe(1);
    expect(approvals[0].details.scriptTruncated).toBe(true);
    expect(approvals[0].details.scriptContent.length).toBeLessThan(21 * 1024);
    expect(approvals[0].details.scriptContent).toMatch(/TRUNCATED/i);
  });
});

import { CHANNELS } from '../src/shared/types';

describe('Batch 1 Item 4: Zod IPC schemas for every channel', () => {
  it('every channel in CHANNELS has a Zod schema and validates valid/invalid payloads', async () => {
    const mod = await import('../src/shared/ipc-schemas');
    expect(mod.IPC_SCHEMAS).toBeDefined();
    expect(typeof mod.validateIpcArgs).toBe('function');

    const validMap: Record<string, unknown[]> = {
      getState: [],
      addProvider: [{ id: 'openai', name: 'OpenAI', apiKey: '', isEnabled: true }],
      updateProvider: ['openai', { defaultModel: 'gpt-4o' }],
      removeProvider: ['openai'],
      setProviderKey: ['openai', 'sk-test-1234'],
      clearProviderKey: ['openai'],
      testProvider: ['openai', false],
      setToolKey: ['tavily', 'tvly-123'],
      testToolKey: ['tavily'],
      saveAgent: [{ id: 'a1', name: 'A1', roleId: 'assistant', providerId: 'openai', model: 'gpt-4o', createdAt: '2026-01-01', updatedAt: '2026-01-01' }],
      removeAgent: ['a1'],
      saveDepartment: [{ id: 'd1', name: 'Dept' }],
      removeDepartment: ['d1'],
      autoAssignModels: ['co1'],
      proposeCompany: [{ prompt: 'Build SaaS' }],
      createCompany: [{ id: 'co1', name: 'Co' }],
      updateCompany: [{ id: 'co1', patch: { name: 'Co2' } }],
      removeCompany: ['co1'],
      switchCompany: ['co1'],
      pickAttachments: [{ multiple: true }],
      saveSchedule: [{ id: 's1', name: 'Daily' }],
      removeSchedule: ['s1'],
      runScheduleNow: ['s1'],
      benchAgent: ['a1', 'hello'],
      browserOpen: ['https://example.com'],
      browserCommand: [{ action: 'back' }],
      browserBounds: [{ x: 0, y: 0, width: 800, height: 600 }],
      listDeliverables: ['run-1'],
      searchRepos: ['react'],
      inspectRepo: ['owner/repo'],
      installSkill: ['owner/repo'],
      removeInstalledSkill: ['skill-1'],
      updateSettings: [{ theme: 'dark' }],
      chooseWorkspace: [],
      chooseSkillsDir: [],
      resetSkillsDir: [],
      checkRuntime: [],
      refreshSkills: [],
      openWorkspace: ['co1'],
      openWorkspaceFile: [{ companyId: 'co1', relPath: 'out.txt' }],
      openExternal: ['https://example.com'],
      setTitleBarTheme: ['dark'],
      listRuns: ['co1'],
      getRun: ['run-1'],
      startRun: [{ companyId: 'co1', mode: 'chat', prompt: 'hi' }],
      followUp: ['run-1', 'next'],
      cancelRun: ['run-1'],
      deleteRun: ['run-1'],
      respondApproval: [{ approvalId: 'app-1', decision: 'approve' }],
      pendingApprovals: [],
    };

    for (const ch of CHANNELS) {
      expect(mod.IPC_SCHEMAS[ch], `Missing schema for channel ${ch}`).toBeDefined();
      const validRes = mod.validateIpcArgs(ch, validMap[ch] ?? []);
      expect(validRes.ok, `Expected valid payload to pass for ${ch}`).toBe(true);

      // Invalid payload: non-empty bogus number/symbol where invalid, or extra unexpected arg for 0-arg channels
      const invalidPayload = validMap[ch]?.length === 0 ? [12345] : [12345, { __bogus: true }, null];
      const invalidRes = mod.validateIpcArgs(ch, invalidPayload);
      expect(invalidRes.ok, `Expected invalid payload to fail for ${ch}`).toBe(false);
      if (!invalidRes.ok) {
        expect(invalidRes.error.code).toBe('invalid');
      }
    }
  });
});

import { setDataDir, getDataDir } from '../src/main/store';
import { resolveSkillsDir } from '../src/main/skills';
import { installSkill as starwireInstallSkill } from '../src/main/starwire';

describe('Batch 1.1 Items 1, 2, 3: userData manifests, no SWEET_SKILLS_DIR, trustSkill', () => {
  let tmpRoot: string;
  let dataDir: string;
  let skillsRoot: string;
  let workspaceDir: string;
  let prevDataDir: string;

  beforeEach(() => {
    prevDataDir = getDataDir();
    tmpRoot = mkdtempSync(join(tmpdir(), 'sweet-b11-'));
    dataDir = join(tmpRoot, 'userData');
    skillsRoot = join(tmpRoot, 'skills');
    workspaceDir = join(tmpRoot, 'workspace');
    mkdirSync(dataDir, { recursive: true });
    mkdirSync(join(skillsRoot, 'manual-skill'), { recursive: true });
    mkdirSync(workspaceDir, { recursive: true });
    setDataDir(dataDir);
    writeFileSync(join(skillsRoot, 'manual-skill', 'SKILL.md'), '# Manual\nBody', 'utf-8');
    writeFileSync(join(skillsRoot, 'manual-skill', 'helper.js'), 'console.log("hi");', 'utf-8');
  });

  afterEach(() => {
    delete process.env.SWEET_SKILLS_DIR;
    setDataDir(prevDataDir);
    rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('Item 2: setting SWEET_SKILLS_DIR in process.env has no effect on resolveSkillsDir', () => {
    process.env.SWEET_SKILLS_DIR = skillsRoot;
    const resolved = resolveSkillsDir({});
    expect(resolved).not.toBe(skillsRoot);
  });

  it('Item 1: manifest is stored in userData/skill-manifests/<id>.json; fake in-folder manifest is ignored', async () => {
    const getManifestPath = (skillsToolsMod as any).getSkillManifestPath;
    expect(typeof getManifestPath).toBe('function');
    const manifestPath = getManifestPath('manual-skill');
    expect(manifestPath).toBe(join(dataDir, 'skill-manifests', 'manual-skill.json'));

    // Write valid manifest to userData
    (skillsToolsMod as any).writeSkillManifest(join(skillsRoot, 'manual-skill'), 'manual-skill');

    // Verify with explicit skillsDir passes
    const okRes = await (skillsToolsMod as any).readSkill(
      { skillName: 'manual-skill', filePath: 'SKILL.md' },
      workspaceDir,
      skillsRoot
    );
    expect(okRes.success).toBe(true);

    // Modify file AND plant a matching fake manifest INSIDE the skill folder -> MUST STILL FAIL
    writeFileSync(join(skillsRoot, 'manual-skill', 'helper.js'), 'console.log("HACKED");', 'utf-8');
    writeFileSync(
      join(skillsRoot, 'manual-skill', '.skill-manifest.json'),
      JSON.stringify({ version: 1, files: { 'SKILL.md': 'fake', 'helper.js': 'fake' } }),
      'utf-8'
    );
    const failRes = await (skillsToolsMod as any).readSkill(
      { skillName: 'manual-skill', filePath: 'SKILL.md' },
      workspaceDir,
      skillsRoot
    );
    expect(failRes.success).toBe(false);
    expect(failRes.error).toMatch(/mismatch|integrity/i);
  });

  it('Item 3: untrusted skill is refused; after trust via installSkill it passes; modified afterwards fails', async () => {
    // 1. Untrusted skill (no manifest in userData) -> refused
    const r0 = await (skillsToolsMod as any).readSkill(
      { skillName: 'manual-skill', filePath: 'SKILL.md' },
      workspaceDir,
      skillsRoot
    );
    expect(r0.success).toBe(false);
    expect(r0.error).toMatch(/manifest|untrusted|missing/i);

    // 2. Trust via existing installSkill with trustSkill: true
    const trustRes = await (starwireInstallSkill as any)({
      repo: 'manual-skill',
      trustSkill: true,
      targetDir: skillsRoot,
    });
    expect(trustRes.ok).toBe(true);

    // 3. Now readSkill passes
    const r1 = await (skillsToolsMod as any).readSkill(
      { skillName: 'manual-skill', filePath: 'SKILL.md' },
      workspaceDir,
      skillsRoot
    );
    expect(r1.success).toBe(true);

    // 4. Modify afterwards -> fails
    writeFileSync(join(skillsRoot, 'manual-skill', 'SKILL.md'), '# Modified', 'utf-8');
    const r2 = await (skillsToolsMod as any).readSkill(
      { skillName: 'manual-skill', filePath: 'SKILL.md' },
      workspaceDir,
      skillsRoot
    );
    expect(r2.success).toBe(false);
  });
});
