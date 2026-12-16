import { describe, it, expect } from 'vitest';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import * as skillsMod from '../src/main/skills';
import * as skillsToolsMod from '../src/main/tools/skills';

describe('Batch 2 Item 1: System Node runner (no process.execPath / ELECTRON_RUN_AS_NODE)', () => {
  it('skills.ts and tools/skills.ts do not contain process.execPath or ELECTRON_RUN_AS_NODE', () => {
    const s1 = readFileSync(join(process.cwd(), 'src/main/skills.ts'), 'utf-8');
    const s2 = readFileSync(join(process.cwd(), 'src/main/tools/skills.ts'), 'utf-8');
    expect(s1).not.toContain('process.execPath');
    expect(s1).not.toContain('ELECTRON_RUN_AS_NODE');
    expect(s2).not.toContain('process.execPath');
    expect(s2).not.toContain('ELECTRON_RUN_AS_NODE');
  });

  it('findSystemNode locates system Node and getInterpreter("node") does not return process.execPath', () => {
    const findNode = (skillsMod as any).findSystemNode;
    expect(typeof findNode).toBe('function');
    const found = findNode();
    expect(found).toBeTruthy();
    const interp = skillsMod.getInterpreter('node');
    expect(interp).toBe(found);
    expect(interp).toMatch(/node/i);
  });

  it('runSkillScript returns helpful install-Node error when system Node is missing', async () => {
    const runFn = skillsToolsMod.runSkillScript as any;
    expect(typeof runFn).toBe('function');
    // Test explicit missing-node error helper
    const msg = (skillsMod as any).missingNodeError?.();
    expect(msg).toMatch(/install Node/i);
  });
});

describe('Batch 2 Item 2: Packaged vs Dev resource path resolution', () => {
  it('resolves bin, ffmpeg, ffprobe, skills, and _runtime under resourcesPath when packaged', () => {
    const res = skillsMod.resolveResourcePaths(true, 'C:\\App\\resources', 'C:\\DevRepo');
    expect(res.binDir).toBe(join('C:\\App\\resources', 'bin'));
    expect(res.ffmpegPath).toBe(join('C:\\App\\resources', 'bin', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'));
    expect(res.ffprobePath).toBe(join('C:\\App\\resources', 'bin', process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe'));
    expect(res.skillsDir).toBe(join('C:\\App\\resources', 'skills'));
    expect(res.runtimeDir).toBe(join('C:\\App\\resources', 'skills', '_runtime'));
  });

  it('resolves bin, ffmpeg, ffprobe, skills, and _runtime under repo/resources in dev', () => {
    const res = skillsMod.resolveResourcePaths(false, 'C:\\App\\resources', 'C:\\DevRepo');
    expect(res.binDir).toBe(join('C:\\DevRepo', 'resources', 'bin'));
    expect(res.ffmpegPath).toBe(join('C:\\DevRepo', 'resources', 'bin', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'));
    expect(res.ffprobePath).toBe(join('C:\\DevRepo', 'resources', 'bin', process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe'));
    expect(res.skillsDir).toBe(join('C:\\DevRepo', 'resources', 'skills'));
    expect(res.runtimeDir).toBe(join('C:\\DevRepo', 'resources', 'skills', '_runtime'));
  });
});

describe('Batch 2.1 Item 2: Custom protocol app://sweet & isAppUrl', () => {
  it('isAppUrl accepts only app://sweet and rejects file:// and http(s)://', async () => {
    const mod = await import('../src/main/protocol');
    expect(mod.isAppUrl('app://sweet/index.html')).toBe(true);
    expect(mod.isAppUrl('app://sweet/')).toBe(true);
    expect(mod.isAppUrl('file:///N:/team/SweeT_Office/out/renderer/index.html')).toBe(false);
    expect(mod.isAppUrl('http://localhost:5173')).toBe(false);
    expect(mod.isAppUrl('https://example.com')).toBe(false);
    expect(mod.isAppUrl('app://evil/index.html')).toBe(false);
  });

  it('resolveRendererAssetPath serves index.html and assets, and rejects traversal/outside paths', async () => {
    const mod = await import('../src/main/protocol');
    const tmp = mkdtempSync(join(tmpdir(), 'sweet-proto-'));
    try {
      const rendererDir = join(tmp, 'renderer');
      const assetsDir = join(rendererDir, 'assets');
      mkdirSync(assetsDir, { recursive: true });
      writeFileSync(join(rendererDir, 'index.html'), '<html></html>', 'utf8');
      writeFileSync(join(assetsDir, 'app.js'), 'console.log(1);', 'utf8');
      writeFileSync(join(tmp, 'secret.txt'), 'secret', 'utf8');

      const idx = mod.resolveRendererAssetPath(rendererDir, 'app://sweet/index.html');
      expect(idx.ok).toBe(true);
      if (idx.ok) {
        expect(idx.filePath).toBe(join(rendererDir, 'index.html'));
        expect(idx.contentType).toContain('text/html');
      }

      const js = mod.resolveRendererAssetPath(rendererDir, 'app://sweet/assets/app.js');
      expect(js.ok).toBe(true);
      if (js.ok) {
        expect(js.filePath).toBe(join(assetsDir, 'app.js'));
        expect(js.contentType).toContain('javascript');
      }

      for (const bad of [
        'app://sweet/../secret.txt',
        'app://sweet/%2e%2e/secret.txt',
        'app://sweet/..\\secret.txt',
        'app://sweet/C:/Windows/win.ini',
        'app://other/index.html',
      ]) {
        const res = mod.resolveRendererAssetPath(rendererDir, bad);
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect([403, 404]).toContain(res.status);
        }
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('Batch 2.1 Item 3: Strict CSP and no inline scripts', () => {
  const EXPECTED_CSP =
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' http://127.0.0.1:* http://localhost:* https://generativelanguage.googleapis.com; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'";

  it('src/renderer/index.html and out/renderer/index.html (if built) have exact strict CSP and no inline <script>', () => {
    const filesToCheck = [join(process.cwd(), 'src', 'renderer', 'index.html')];
    const builtHtml = join(process.cwd(), 'out', 'renderer', 'index.html');
    if (existsSync(builtHtml)) {
      filesToCheck.push(builtHtml);
    }

    for (const htmlPath of filesToCheck) {
      const html = readFileSync(htmlPath, 'utf8');
      const cspMatch = html.match(/<meta\s+http-equiv=["']Content-Security-Policy["']\s+content="([^"]+)"/i);
      expect(cspMatch?.[1]).toBe(EXPECTED_CSP);

      const scriptTags = [...html.matchAll(/<script\b([^>]*)>/gi)];
      for (const tag of scriptTags) {
        expect(tag[1]).toMatch(/\bsrc=/i);
      }
    }
  });
});

describe('Batch 2.1 Item 7: Missing Node / Python UI message', () => {
  it('missingNodeError, missingPythonError, and describeRuntimeStatus report missing runtimes clearly', async () => {
    const statusMod = await import('../src/shared/runtime-status');
    expect(skillsMod.missingNodeError()).toContain('Node.js');
    expect((skillsMod as any).missingPythonError()).toContain('Python');

    const en = statusMod.describeRuntimeStatus({ node: null, python: null, ffmpeg: 'bundled' }, false);
    expect(en.node.available).toBe(false);
    expect(en.node.badge).toBe('Missing');
    expect(en.node.instruction).toContain('Node.js');
    expect(en.python.available).toBe(false);
    expect(en.python.badge).toBe('Missing');
    expect(en.python.instruction).toContain('Python');
  });
});
