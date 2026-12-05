import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getPath: vi.fn().mockReturnValue(tmpdir()),
  },
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(false),
    encryptString: vi.fn((s: string) => Buffer.from(s)),
    decryptString: vi.fn((b: Buffer) => b.toString('utf8')),
  },
}));

vi.mock('../src/main/store', () => ({
  readJson: vi.fn(),
  writeJson: vi.fn().mockResolvedValue(undefined),
  getDataDir: vi.fn().mockReturnValue(tmpdir()),
}));

vi.mock('../src/main/health', () => ({
  isInCooldown: vi.fn().mockReturnValue(false),
  recordFailureKind: vi.fn().mockResolvedValue(undefined),
  recordSuccess: vi.fn().mockResolvedValue(undefined),
  getFailuresCount: vi.fn().mockReturnValue(0),
}));

vi.mock('../src/main/router', () => ({
  chooseModel: vi.fn().mockResolvedValue({ providerId: 'p1', model: 'm1' }),
  recordTask: vi.fn().mockResolvedValue(undefined),
  recordReview: vi.fn().mockResolvedValue(undefined),
  recordFailure: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../src/main/runs', () => ({
  saveRun: vi.fn().mockResolvedValue(undefined),
}));

function startMockServer(handler: (req: IncomingMessage, res: ServerResponse) => void) {
  return new Promise<{ url: string; close: () => Promise<void> }>((resolve) => {
    const server = createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
  });
}

describe('Batch 3A Item 2: 17 agent tools, kie_upload, and find_repos', () => {
  it('buildToolDefinitions exposes the exact 17 original agent tools and respects disabledTools', async () => {
    const engine = await import('../src/main/engine');
    const defs = engine.buildToolDefinitions({ id: 'a1', tools: [] }, { settings: {} });
    const names = Object.keys(defs).sort();
    const expected = [
      'list_files',
      'read_file',
      'view_image',
      'write_file',
      'kie_generate',
      'kie_upload',
      'find_repos',
      'stock_footage',
      'web_search',
      'read_url',
      'youtube_transcript',
      'github_search',
      'github_read',
      'read_skill',
      'copy_skill_file',
      'run_skill_script',
      'get_datetime',
    ].sort();
    expect(names).toEqual(expected);
    expect(names.length).toBe(17);

    const disabledDefs = engine.buildToolDefinitions(
      { id: 'a1', tools: [] },
      { settings: { disabledTools: ['kie_upload', 'find_repos'] } }
    );
    expect(disabledDefs['kie_upload']).toBeUndefined();
    expect(disabledDefs['find_repos']).toBeUndefined();
  });

  it('kieUploadTool and findReposTool have untrusted=true, risk, and inputSchema', async () => {
    const media = await import('../src/main/tools/media');
    const repos = await import('../src/main/tools/repos');
    expect(media.kieUploadTool.untrusted).toBe(true);
    expect(media.kieUploadTool.risk).toBeTruthy();
    expect(media.kieUploadTool.inputSchema).toBeTruthy();
    expect(repos.findReposTool.untrusted).toBe(true);
    expect(repos.findReposTool.risk).toBeTruthy();
    expect(repos.findReposTool.inputSchema).toBeTruthy();
  });

  it('kieUpload: success, auth failure, size limit, and path escape rejected', async () => {
    const media = await import('../src/main/tools/media');
    const ws = mkdtempSync(join(tmpdir(), 'sweet-kie-'));
    const outside = mkdtempSync(join(tmpdir(), 'sweet-kie-out-'));
    writeFileSync(join(ws, 'clip.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    writeFileSync(join(ws, 'big.png'), 'x'.repeat(2048), 'utf8');
    writeFileSync(join(outside, 'secret.png'), 'nope', 'utf8');

    const srv = await startMockServer((req, res) => {
      if (req.headers.authorization !== 'Bearer good-key') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ code: 401, error: 'unauthorized' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ code: 200, data: { downloadUrl: 'https://cdn.kie.ai/uploaded/clip.png' } }));
    });

    try {
      const okRes = await media.kieUpload({ path: 'clip.png' }, ws, {
        apiUrl: `${srv.url}/api/file-base64-upload`,
        apiKey: 'good-key',
        allowLocal: true,
      });
      expect(okRes.success).toBe(true);
      expect((okRes.data as any).url).toBe('https://cdn.kie.ai/uploaded/clip.png');

      const authRes = await media.kieUpload({ path: 'clip.png' }, ws, {
        apiUrl: `${srv.url}/api/file-base64-upload`,
        apiKey: 'bad-key',
        allowLocal: true,
      });
      expect(authRes.success).toBe(false);

      const sizeRes = await media.kieUpload({ path: 'big.png' }, ws, {
        apiUrl: `${srv.url}/api/file-base64-upload`,
        apiKey: 'good-key',
        maxBytes: 1024,
        allowLocal: true,
      });
      expect(sizeRes.success).toBe(false);

      const escapeRes = await media.kieUpload({ path: '../outside/secret.png' }, ws, {
        apiUrl: `${srv.url}/api/file-base64-upload`,
        apiKey: 'good-key',
        allowLocal: true,
      });
      expect(escapeRes.success).toBe(false);
    } finally {
      await srv.close();
      rmSync(ws, { recursive: true, force: true });
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('findRepos: queries Starwire searchRepos with query and count', async () => {
    const repos = await import('../src/main/tools/repos');
    const starwire = await import('../src/main/starwire');
    const spy = vi.spyOn(starwire, 'searchRepos').mockResolvedValue([
      {
        repo: 'sweet/demo-repo',
        name: 'demo-repo',
        line: 'Demo repo',
        stars: 42,
        language: 'TypeScript',
      } as any,
    ]);

    try {
      const okRes = await repos.findRepos({ query: 'electron', count: 5 }, process.cwd());
      expect(okRes.success).toBe(true);
      expect((okRes.data as any).results[0].name).toBe('sweet/demo-repo');
      expect(spy).toHaveBeenCalledWith(expect.objectContaining({ q: 'electron', limit: 5 }));
    } finally {
      spy.mockRestore();
    }
  });
});

describe('Batch 3A Items 3 & 4: Engine caps, CLOSING_RESERVE, 30m script timeout, and defaults', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('CLOSING_RESERVE stops tool loop early and triggers a final closing answer without tools', async () => {
    const engine = await import('../src/main/engine');
    const providers = await import('../src/main/providers');

    expect(engine.SKILL_STEP_TOKEN_CAP).toBe(600000);
    expect(engine.CLOSING_RESERVE).toBe(60000);

    const calls: Array<{ tools?: unknown }> = [];
    vi.spyOn(providers, 'adapterFor').mockReturnValue({
      createConversation: () => ({
        send: async (opts: any) => {
          calls.push({ tools: opts.tools });
          if (calls.length === 1) {
            return {
              text: '',
              toolCalls: [{ id: 'c1', type: 'function', function: { name: 'get_datetime', arguments: '{}' } }],
              usage: { input: 65000, output: 1000 }, // 66,000 >= 120,000 - 60,000 (CLOSING_RESERVE)
            };
          }
          return {
            text: 'Final closing answer',
            toolCalls: [],
            usage: { input: 5000, output: 500 },
          };
        },
      }),
    } as any);

    const events: Array<{ event: string; data: any }> = [];
    const runRes = await engine.startRun(
      {
        emit: (event, data) => events.push({ event, data }),
        getState: () => ({
          companies: [{ id: 'c1', name: 'Test' }],
          agents: [
            {
              id: 'a1',
              name: 'A1',
              companyId: 'c1',
              tools: ['get_datetime'],
              providerId: 'p1',
              model: 'm1',
            },
          ],
          providers: [{ id: 'p1', name: 'OpenAI', kind: 'openai', apiKey: 'k', defaultModel: 'm1', isEnabled: true }],
          settings: { modelPolicy: 'smart' },
        }),
      },
      { companyId: 'c1', prompt: 'hi', mode: 'chat', agentId: 'a1' }
    );

    expect(runRes.error).toBeUndefined();
    expect(runRes.ok).toBe(true);
    expect(calls.length).toBe(2);
    expect(calls[1].tools).toBeUndefined();
    const doneEvt = events.find((e) => e.event === 'delta' && e.data?.text === 'Final closing answer');
    expect(doneEvt).toBeDefined();
  });

  it('skill-script step gets SKILL_STEP_TOKEN_CAP=600000 instead of STEP_TOKEN_CAP=120000', async () => {
    const engine = await import('../src/main/engine');
    const providers = await import('../src/main/providers');

    const calls: Array<{ tools?: unknown }> = [];
    vi.spyOn(providers, 'adapterFor').mockReturnValue({
      createConversation: () => ({
        send: async (opts: any) => {
          calls.push({ tools: opts.tools });
          if (calls.length === 1) {
            return {
              text: '',
              toolCalls: [{ id: 'c1', type: 'function', function: { name: 'get_datetime', arguments: '{}' } }],
              usage: { input: 150000, output: 1000 }, // > 120,000, but < 600,000 - 60,000
            };
          }
          if (calls.length === 2) {
            return {
              text: '',
              toolCalls: [{ id: 'c2', type: 'function', function: { name: 'get_datetime', arguments: '{}' } }],
              usage: { input: 5000, output: 500 },
            };
          }
          return { text: 'Done with skill budget', toolCalls: [], usage: { input: 1000, output: 100 } };
        },
      }),
    } as any);

    const events: Array<{ event: string; data: any }> = [];
    const runRes = await engine.startRun(
      {
        emit: (event, data) => events.push({ event, data }),
        getState: () => ({
          companies: [{ id: 'c1', name: 'Test' }],
          agents: [
            {
              id: 'a1',
              name: 'A1',
              companyId: 'c1',
              tools: ['get_datetime', 'run_skill_script'],
              providerId: 'p1',
              model: 'm1',
            },
          ],
          providers: [{ id: 'p1', name: 'OpenAI', kind: 'openai', apiKey: 'k', defaultModel: 'm1', isEnabled: true }],
          settings: { modelPolicy: 'smart' },
        }),
      },
      { companyId: 'c1', prompt: 'hi', mode: 'chat', agentId: 'a1' }
    );

    expect(runRes.error).toBeUndefined();
    expect(runRes.ok).toBe(true);

    expect(calls.length).toBe(3);
    expect(calls[1].tools).toBeDefined();
    expect(events.some((e) => e.event === 'delta' && e.data?.text === 'Done with skill budget')).toBe(true);
  });

  it('SKILL_SCRIPT_TIMEOUT_MS is 1,800,000 ms (30 minutes) and does not time out at 60,000 ms (fake timers)', async () => {
    vi.useFakeTimers();
    const skillsTools = await import('../src/main/tools/skills');
    expect(skillsTools.SKILL_SCRIPT_TIMEOUT_MS).toBe(1800000);

    const root = mkdtempSync(join(tmpdir(), 'sweet-timeout-'));
    const skillsDir = join(root, 'skills');
    const skillDir = join(skillsDir, 'demo-skill');
    mkdirSync(skillDir, { recursive: true });
    const scriptBody = 'setInterval(() => {}, 10000);\n';
    writeFileSync(join(skillDir, 'long.js'), scriptBody, 'utf8');

    const manifestDir = join(tmpdir(), 'skill-manifests');
    mkdirSync(manifestDir, { recursive: true });
    const hash = createHash('sha256').update(Buffer.from(scriptBody)).digest('hex');
    writeFileSync(
      join(manifestDir, 'demo-skill.json'),
      JSON.stringify({ skillId: 'demo-skill', files: { 'long.js': hash } }),
      'utf8'
    );

    let finished = false;
    const promise = skillsTools
      .runSkillScript({ skillName: 'demo-skill', scriptName: 'long.js' }, root, skillsDir)
      .then((res) => {
        finished = true;
        return res;
      });

    // Advance past 60,000 ms — must NOT have timed out yet
    await vi.advanceTimersByTimeAsync(60000);
    expect(finished).toBe(false);

    // Advance remaining 1,740,000 ms to reach 1,800,000 ms — must time out now
    await vi.advanceTimersByTimeAsync(1740000);
    const res = await promise;
    expect(finished).toBe(true);
    expect(res.success).toBe(false);
    expect(res.error).toContain('1800000ms');

    rmSync(root, { recursive: true, force: true });
    rmSync(join(manifestDir, 'demo-skill.json'), { force: true });
  });

  it('defaults in config.ts match spec (theme dark, modelPolicy smart, uiScale 0.9, critiqueRounds 1, maxToolIterations 6, maxRunTokens 600000)', async () => {
    const cfg = await import('../src/main/config');
    const starter = cfg.getStarterData();
    expect(starter.settings.theme).toBe('dark');
    expect(starter.settings.modelPolicy).toBe('smart');
    expect(starter.settings.uiScale).toBe(0.9);
    expect(starter.settings.critiqueRounds).toBe(1);
    expect(starter.settings.maxToolIterations).toBe(6);
    expect(starter.settings.maxRunTokens).toBe(600000);
  });
});
