import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('Task 9: Dedicated workspace subfolder & appData isolation', () => {
  let tempDir: string;
  let prevDataDir: string | undefined;

  beforeEach(() => {
    prevDataDir = process.env.SWEET_DATA_DIR;
    tempDir = mkdtempSync(join(tmpdir(), 'sweet-task9-'));
    process.env.SWEET_DATA_DIR = tempDir;
    vi.resetModules();

    // Create sensitive files in dataDir
    writeFileSync(join(tempDir, 'vault.json'), '{"secret":"do-not-read"}', 'utf8');
    writeFileSync(join(tempDir, 'config.json'), '{"version":1}', 'utf8');
    mkdirSync(join(tempDir, 'runs'), { recursive: true });
    writeFileSync(join(tempDir, 'runs', 'r1.json'), '{"id":"r1"}', 'utf8');
    mkdirSync(join(tempDir, 'logs'), { recursive: true });
    writeFileSync(join(tempDir, 'logs', 'app.log'), 'log-line\n', 'utf8');
  });

  afterEach(() => {
    if (prevDataDir === undefined) delete process.env.SWEET_DATA_DIR;
    else process.env.SWEET_DATA_DIR = prevDataDir;
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('1. effective workspace defaults to userData/workspace when setting is empty', async () => {
    const storeMod = await import('../src/main/store');
    expect(typeof (storeMod as any).resolveEffectiveWorkspaceDir).toBe('function');
    const eff = (storeMod as any).resolveEffectiveWorkspaceDir({});
    expect(eff).toBe(join(tempDir, 'workspace'));
  });

  it('2. file tools block reading/writing/listing vault.json, config.json, runs/, logs/ via traversal, absolute path, case difference, symlink, or direct dataDir', async () => {
    const { resolveSafePath, readFile, writeFile, listFiles } = await import('../src/main/tools/files');
    const ws = join(tempDir, 'workspace');
    mkdirSync(ws, { recursive: true });

    // Traversal
    expect(() => resolveSafePath(ws, '../vault.json')).toThrow();
    expect(() => resolveSafePath(ws, '..\\config.json')).toThrow();
    // Absolute path
    expect(() => resolveSafePath(ws, join(tempDir, 'vault.json'))).toThrow();
    // Case difference on Windows
    const upperVault = join(tempDir.toUpperCase(), 'VAULT.JSON');
    expect(() => resolveSafePath(ws, upperVault)).toThrow();
    // Direct dataDir passed as workspaceDir
    expect(() => resolveSafePath(tempDir, 'vault.json')).toThrow();
    expect(() => resolveSafePath(tempDir, 'runs/r1.json')).toThrow();
    expect(() => resolveSafePath(tempDir, 'logs/app.log')).toThrow();

    const readRes = await readFile({ path: 'vault.json' }, tempDir);
    expect(readRes.success).toBe(false);
    const writeRes = await writeFile({ path: 'config.json', content: 'pwn' }, tempDir);
    expect(writeRes.success).toBe(false);
    expect(readFileSync(join(tempDir, 'config.json'), 'utf8')).toBe('{"version":1}');
    const listRes = await listFiles({ path: 'runs' }, tempDir);
    expect(listRes.success).toBe(false);

    // Symlink / junction inside workspace pointing to dataDir/runs or vault.json
    const linkPath = join(ws, 'escape-runs');
    let linked = false;
    try {
      symlinkSync(join(tempDir, 'runs'), linkPath, 'junction');
      linked = true;
    } catch {
      linked = false;
    }
    if (linked) {
      expect(() => resolveSafePath(ws, 'escape-runs/r1.json')).toThrow();
    }

    // Allowed inside userData/workspace
    const okWrite = await writeFile({ path: 'hello.txt', content: 'world' }, ws);
    expect(okWrite.success).toBe(true);
    expect(existsSync(join(ws, 'hello.txt'))).toBe(true);
  });

  it('3. copySkillFile cannot escape workspace via ../vault.json', async () => {
    const { copySkillFile } = await import('../src/main/tools/skills');
    const skillsDir = join(tempDir, 'skills');
    const skillDir = join(skillsDir, 'demo-skill');
    mkdirSync(skillDir, { recursive: true });
    writeFileSync(join(skillDir, 'SKILL.md'), '---\nname: demo-skill\n---\n', 'utf8');
    writeFileSync(join(skillDir, 'note.txt'), 'hi', 'utf8');

    const ws = join(tempDir, 'workspace');
    mkdirSync(ws, { recursive: true });
    const res = await copySkillFile(
      { skillName: 'demo-skill', sourcePath: 'note.txt', destPath: '../vault.json' },
      ws,
      skillsDir
    );
    expect(res.success).toBe(false);
    expect(readFileSync(join(tempDir, 'vault.json'), 'utf8')).toBe('{"secret":"do-not-read"}');
  });

  it('4. detects legacy user files in dataDir without moving or deleting them', async () => {
    const storeMod = await import('../src/main/store');
    writeFileSync(join(tempDir, 'old-report.txt'), 'keep me', 'utf8');
    expect(typeof (storeMod as any).hasLegacyUserFilesInDataDir).toBe('function');
    expect((storeMod as any).hasLegacyUserFilesInDataDir()).toBe(true);
    expect(existsSync(join(tempDir, 'old-report.txt'))).toBe(true);
  });
});
