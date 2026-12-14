import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('Stage A Security: Items 1, 2, 6, and openExternal (Item 7)', () => {
  let tempDir: string;
  let prevDataDir: string | undefined;

  beforeEach(() => {
    prevDataDir = process.env.SWEET_DATA_DIR;
    tempDir = mkdtempSync(join(tmpdir(), 'sweet-stageA-'));
    process.env.SWEET_DATA_DIR = tempDir;
    vi.resetModules();
  });

  afterEach(() => {
    delete process.env.FAKE_SECRET_TEST;
    delete process.env.ELECTRON_TEST_SECRET;
    delete process.env.SWEET_TEST_SECRET;
    delete process.env.OPENAI_API_KEY;
    delete process.env.PLANTED_VAR_ABC;
    delete process.env.DATABASE_URL;
    delete process.env.PGPASSWORD;
    delete process.env.AWS_ACCESS_KEY_ID;
    delete process.env.GH_PAT;
    if (prevDataDir === undefined) delete process.env.SWEET_DATA_DIR;
    else process.env.SWEET_DATA_DIR = prevDataDir;
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('Item 1 & 2: runSkillScript uses explicit env allowlist (no process.env secrets) and cwd=workspaceDir', async () => {
    process.env.FAKE_SECRET_TEST = 'top-secret-value';
    process.env.ELECTRON_TEST_SECRET = 'electron-secret';
    process.env.SWEET_TEST_SECRET = 'sweet-secret';
    process.env.OPENAI_API_KEY = 'sk-test1234567890abcd';

    const skillsDir = join(tempDir, 'skills');
    const skillDir = join(skillsDir, 'env-probe');
    const wsDir = join(tempDir, 'workspace');
    mkdirSync(skillDir, { recursive: true });
    mkdirSync(wsDir, { recursive: true });

    writeFileSync(join(skillDir, 'SKILL.md'), '# Probe', 'utf8');
    writeFileSync(
      join(skillDir, 'probe.js'),
      'console.log(JSON.stringify({ cwd: process.cwd(), envKeys: Object.keys(process.env), fake: process.env.FAKE_SECRET_TEST || null, elec: process.env.ELECTRON_TEST_SECRET || null, sweet: process.env.SWEET_TEST_SECRET || null, openai: process.env.OPENAI_API_KEY || null }));',
      'utf8'
    );

    const { writeSkillManifest, runSkillScript } = await import('../src/main/tools/skills');
    writeSkillManifest(skillDir, 'env-probe');

    const res = await runSkillScript(
      { skillName: 'env-probe', scriptName: 'probe.js' },
      wsDir,
      skillsDir
    );
    expect(res.success).toBe(true);
    const out = JSON.parse(String((res.data as any).stdout).trim());
    expect(out.fake).toBeNull();
    expect(out.elec).toBeNull();
    expect(out.sweet).toBeNull();
    expect(out.openai).toBeNull();
    expect(out.envKeys).not.toContain('FAKE_SECRET_TEST');
    expect(out.envKeys).not.toContain('ELECTRON_TEST_SECRET');
    expect(out.envKeys).not.toContain('SWEET_TEST_SECRET');
    expect(out.cwd.toLowerCase()).toBe(realpathSync(wsDir).toLowerCase());
  });

  it('Item 1 strict allowlist: blocks innocent-looking env vars (PLANTED_VAR_ABC, DATABASE_URL, GH_PAT, PGPASSWORD, AWS_ACCESS_KEY_ID) while keeping NODE_PATH, PYTHONPATH, PATH runtime prefix, and allowlisted vars', async () => {
    process.env.PLANTED_VAR_ABC = 'planted-val';
    process.env.DATABASE_URL = 'postgres://u:p@localhost/db';
    process.env.PGPASSWORD = 'pg-password';
    process.env.AWS_ACCESS_KEY_ID = 'AKIA1234567890';
    process.env.GH_PAT = 'ghp_testtoken12345';

    const skillsDir = join(tempDir, 'skills');
    const skillDir = join(skillsDir, 'env-strict');
    const wsDir = join(tempDir, 'workspace');
    mkdirSync(skillDir, { recursive: true });
    mkdirSync(wsDir, { recursive: true });

    writeFileSync(join(skillDir, 'SKILL.md'), '# Strict Env Probe', 'utf8');
    writeFileSync(
      join(skillDir, 'probe.js'),
      'console.log(JSON.stringify({ envKeys: Object.keys(process.env), path: process.env.PATH || process.env.Path || "", nodePath: process.env.NODE_PATH || null, pythonPath: process.env.PYTHONPATH || null, temp: process.env.TEMP || process.env.TMP || null, systemRoot: process.env.SystemRoot || null }));',
      'utf8'
    );

    const { writeSkillManifest, runSkillScript } = await import('../src/main/tools/skills');
    const { scriptRuntime } = await import('../src/main/skills');
    writeSkillManifest(skillDir, 'env-strict');
    const rt = scriptRuntime();

    const res = await runSkillScript(
      { skillName: 'env-strict', scriptName: 'probe.js', env: { PLANTED_VAR_ABC: 'override', CUSTOM_UNSAFE: 'nope' } },
      wsDir,
      skillsDir
    );
    expect(res.success).toBe(true);
    const out = JSON.parse(String((res.data as any).stdout).trim());

    expect(out.envKeys).not.toContain('PLANTED_VAR_ABC');
    expect(out.envKeys).not.toContain('DATABASE_URL');
    expect(out.envKeys).not.toContain('PGPASSWORD');
    expect(out.envKeys).not.toContain('AWS_ACCESS_KEY_ID');
    expect(out.envKeys).not.toContain('GH_PAT');
    expect(out.envKeys).not.toContain('CUSTOM_UNSAFE');

    expect(out.nodePath).toBeTruthy();
    expect(out.pythonPath).toBeTruthy();
    expect(out.path).toContain(rt.runtimeDir);
    if (process.platform === 'win32') {
      expect(out.systemRoot).toBeTruthy();
    }
  });

  it('Item 2: readSkill and runSkillScript block ../ traversal, symlinks, and invalid skillName/skillsDir', async () => {
    const skillsDir = join(tempDir, 'skills');
    const skillDir = join(skillsDir, 'safe-skill');
    const wsDir = join(tempDir, 'workspace');
    mkdirSync(skillDir, { recursive: true });
    mkdirSync(wsDir, { recursive: true });
    writeFileSync(join(tempDir, 'vault.json'), '{"secrets":{}}', 'utf8');
    writeFileSync(join(skillDir, 'SKILL.md'), '# Safe', 'utf8');
    writeFileSync(join(skillDir, 'ok.js'), 'console.log("ok");', 'utf8');

    const { writeSkillManifest, readSkill, runSkillScript } = await import('../src/main/tools/skills');
    writeSkillManifest(skillDir, 'safe-skill');

    const rTraversal = await readSkill({ skillName: 'safe-skill', filePath: '../../vault.json' }, wsDir, skillsDir);
    expect(rTraversal.success).toBe(false);

    const rBadSkill = await readSkill({ skillName: '../runs', filePath: 'x.json' }, wsDir, skillsDir);
    expect(rBadSkill.success).toBe(false);

    const sTraversal = await runSkillScript({ skillName: 'safe-skill', scriptName: '../../evil.js' }, wsDir, skillsDir);
    expect(sTraversal.success).toBe(false);

    // Symlink inside skill pointing to vault.json
    const linkFile = join(skillDir, 'leak.txt');
    let linked = false;
    try {
      symlinkSync(join(tempDir, 'vault.json'), linkFile, 'file');
      linked = true;
    } catch {
      linked = false;
    }
    if (linked) {
      writeSkillManifest(skillDir, 'safe-skill');
      const rSym = await readSkill({ skillName: 'safe-skill', filePath: 'leak.txt' }, wsDir, skillsDir);
      expect(rSym.success).toBe(false);
    }

    // skillsDir pointing to getDataDir()/runs must be rejected
    const badSkillsRes = await readSkill({ skillName: 'safe-skill', filePath: 'SKILL.md' }, wsDir, join(tempDir, 'runs'));
    expect(badSkillsRes.success).toBe(false);
  });

  it('Item 6: starwire shared path guard rejects .., absolute, drive letter, Windows reserved names, and invalid skillId', async () => {
    const starwire = await import('../src/main/starwire');
    const base = join(tempDir, 'skills', 'demo-skill');
    mkdirSync(base, { recursive: true });

    expect(typeof (starwire as any).resolveSafeInstallPath).toBe('function');
    const guard = (starwire as any).resolveSafeInstallPath;

    expect(() => guard(base, '../vault.json')).toThrow();
    expect(() => guard(base, '/etc/passwd')).toThrow();
    expect(() => guard(base, 'C:\\Windows\\win.ini')).toThrow();
    expect(() => guard(base, 'CON')).toThrow();
    expect(() => guard(base, 'sub/NUL.txt')).toThrow();
    expect(() => guard(base, 'sub/ok.md')).not.toThrow();

    const badRemove = await starwire.removeInstalledSkill('../vault.json');
    expect(badRemove.ok).toBe(false);
    const reservedRemove = await starwire.removeInstalledSkill('CON');
    expect(reservedRemove.ok).toBe(false);
  });

  it('Item 7: openExternal allows http/https/mailto only and rejects file:/javascript:', async () => {
    const handlers = new Map<string, (...args: any[]) => any>();
    const openExternalSpy = vi.fn(async () => {});
    let readyCb: (() => void) | null = null;
    let createdWindow: any = null;

    vi.doMock('electron', () => {
      class MockBrowserWindow {
        webContents: any;
        constructor() {
          const mainFrame = { url: 'app://sweet/index.html' };
          this.webContents = {
            mainFrame,
            send: vi.fn(),
            setWindowOpenHandler: vi.fn(),
            on: vi.fn(),
            once: vi.fn(),
            isDestroyed: () => false,
          };
          createdWindow = this;
        }
        loadURL = vi.fn();
        on = vi.fn();
        isDestroyed = () => false;
        setTitleBarOverlay = vi.fn();
      }
      return {
        app: {
          isPackaged: true,
          getPath: () => tempDir,
          requestSingleInstanceLock: () => true,
          whenReady: () => ({ then: (fn: () => void) => { readyCb = fn; } }),
          on: vi.fn(),
          quit: vi.fn(),
          setAsDefaultProtocolClient: vi.fn(),
        },
        BrowserWindow: MockBrowserWindow,
        ipcMain: { handle: (ch: string, fn: (...args: any[]) => any) => handlers.set(ch, fn) },
        dialog: { showOpenDialog: vi.fn() },
        shell: { openExternal: openExternalSpy, openPath: vi.fn() },
        protocol: { registerSchemesAsPrivileged: vi.fn(), handle: vi.fn() },
      };
    });

    await import('../src/main/index');
    if (readyCb) (readyCb as () => void)();
    await new Promise((r) => setTimeout(r, 20));

    const ev = { sender: createdWindow.webContents, senderFrame: createdWindow.webContents.mainFrame };
    const openExt = handlers.get('openExternal')!;

    expect((await openExt(ev, 'https://example.com')).ok).toBe(true);
    expect((await openExt(ev, 'mailto:test@example.com')).ok).toBe(true);
    expect(openExternalSpy).toHaveBeenCalledTimes(2);

    const fileRes = await openExt(ev, 'file:///C:/Windows/win.ini');
    expect(fileRes.ok).toBe(false);
    const jsRes = await openExt(ev, 'javascript:alert(1)');
    expect(jsRes.ok).toBe(false);
    expect(openExternalSpy).toHaveBeenCalledTimes(2);

    vi.doUnmock('electron');
  });
});
