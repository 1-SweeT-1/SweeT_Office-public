import { describe, it, expect } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { getStarterData, loadConfig } from '../src/main/config';
import { resolveSkillsDir, scanSkills, scriptRuntime, missingFfmpegError } from '../src/main/skills';
// @ts-expect-error -- JS helper script
import { checkFfmpegBinaries } from '../scripts/check-ffmpeg.mjs';

describe('Public release checks (Items 2, 3, 4, 6, 7)', () => {
  it('Item 2: starter data & skills discovery work with only _runtime and no goharyai-* defaults', () => {
    const starter = getStarterData();
    expect(starter.agents.length).toBeGreaterThan(0);
    for (const agent of starter.agents) {
      const skills = (agent as any).skills;
      if (Array.isArray(skills)) {
        expect(skills.some((s: string) => s.startsWith('goharyai-'))).toBe(false);
      }
    }
    const dir = resolveSkillsDir({ dir: starter.settings.skillsDir });
    const discovered = scanSkills(dir);
    expect(Array.isArray(discovered)).toBe(true);
  });

  it('Item 3: no hardcoded personal or local workspace paths in SkillsPage or src', () => {
    const skillsPage = readFileSync(
      join(process.cwd(), 'src', 'renderer', 'src', 'pages', 'SkillsPage.tsx'),
      'utf8'
    );
    expect(skillsPage).not.toContain(['N:', 'team', 'SweeT_Office'].join('\\\\'));
    expect(skillsPage).not.toContain(['N:', 'team', 'SweeT_Office'].join('\\'));
    expect(skillsPage).not.toContain(['C:', 'Users', 'Administrator'].join('\\'));
  });

  it('Item 4: checkFfmpegBinaries fails clearly when binaries are missing and missingFfmpegError explains setup', () => {
    const emptyBin = mkdtempSync(join(tmpdir(), 'sweet-empty-bin-'));
    try {
      const res = checkFfmpegBinaries(emptyBin);
      expect(res.ok).toBe(false);
      expect(res.message).toMatch(/ffmpeg\.exe/i);
      expect(res.message).toMatch(/ffprobe\.exe/i);
      expect(res.message).toMatch(/resources[\\/]bin/i);

      const err = missingFfmpegError(emptyBin);
      expect(err).toMatch(/ffmpeg/i);
      expect(err).toMatch(/resources[\\/]bin/i);

      const rt = scriptRuntime();
      expect(rt.ffmpeg).toBeNull();
    } finally {
      rmSync(emptyBin, { recursive: true, force: true });
    }
  });

  it('Item 6: no leftover MERKEVO identifiers in src and legacy saved config loads cleanly', () => {
    const configTs = readFileSync(join(process.cwd(), 'src', 'main', 'config.ts'), 'utf8');
    const modelsPage = readFileSync(
      join(process.cwd(), 'src', 'renderer', 'src', 'pages', 'ModelsPage.tsx'),
      'utf8'
    );
    expect(configTs).not.toContain('MERKEVO_DEPT_IDS');
    expect(modelsPage).not.toContain('MERKEVO_PRESETS');

    const tmpData = mkdtempSync(join(tmpdir(), 'sweet-legacy-cfg-'));
    const prevEnv = process.env.SWEET_DATA_DIR;
    process.env.SWEET_DATA_DIR = tmpData;
    try {
      writeFileSync(
        join(tmpData, 'config.json'),
        JSON.stringify({
          version: 8,
          companies: [{ id: 'default-company', name: 'Old Co', departments: ['general'] }],
          departments: [{ id: 'general', companyId: 'default-company', name: 'General', agents: ['assistant'] }],
          agents: [{ id: 'assistant', companyId: 'default-company', name: 'Assistant', roleId: 'assistant', tools: ['read-file'] }],
          providers: [],
          settings: { theme: 'dark', language: 'ar', skillsDir: '' },
        }),
        'utf8'
      );
      const loaded = loadConfig();
      expect(loaded.companies[0].id).toBe('main');
      expect(loaded.agents.find((a) => a.id === 'assistant')?.tools).toContain('read_file');
    } finally {
      if (prevEnv === undefined) delete process.env.SWEET_DATA_DIR;
      else process.env.SWEET_DATA_DIR = prevEnv;
      rmSync(tmpData, { recursive: true, force: true });
    }
  });

  it('Item 7: production out/main/index.js keeps --smoke-check and strips all test/mock flags', () => {
    const builtMain = join(process.cwd(), 'out', 'main', 'index.js');
    if (!existsSync(builtMain)) return;
    const code = readFileSync(builtMain, 'utf8');
    expect(code).toContain('--smoke-check');
    expect(code).not.toContain('--smoke-mock-url');
    expect(code).not.toContain('--smoke-mock-model');
    expect(code).not.toContain('--smoke-user-data');
    expect(code).not.toContain('--smoke-out');
    expect(code).not.toContain('--capture-screenshots');
  });

  it('Item 7b: packaged app ignores --smoke-mock-url in production build', async () => {
    const exePath = join(process.cwd(), 'release', 'win-unpacked', 'SweeT Office.exe');
    if (!existsSync(exePath)) return;

    let hits = 0;
    const srv = createServer((_req, res) => {
      hits += 1;
      res.writeHead(200);
      res.end('ok');
    });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
    const addr = srv.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    try {
      const code = await new Promise<number | null>((resolve, reject) => {
        const child = spawn(
          exePath,
          ['--smoke-check', `--smoke-mock-url=http://127.0.0.1:${port}/v1`],
          { stdio: 'ignore', windowsHide: true }
        );
        child.on('error', reject);
        child.on('exit', (c) => resolve(c));
      });
      expect(code).toBe(0);
      expect(hits).toBe(0);
    } finally {
      srv.close();
    }
  }, 30000);
});
