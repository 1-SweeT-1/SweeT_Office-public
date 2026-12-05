import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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
  readJson: vi.fn().mockReturnValue({}),
  writeJson: vi.fn().mockResolvedValue(undefined),
  getDataDir: vi.fn().mockReturnValue(tmpdir()),
}));

vi.mock('../src/main/health', () => ({
  isInCooldown: vi.fn().mockReturnValue(false),
  recordFailureKind: vi.fn().mockResolvedValue(undefined),
  recordSuccess: vi.fn().mockResolvedValue(undefined),
  getFailuresCount: vi.fn().mockReturnValue(0),
}));

vi.mock('../src/main/runs', () => ({
  saveRun: vi.fn().mockResolvedValue(undefined),
  getRun: vi.fn().mockResolvedValue(null),
  listRuns: vi.fn().mockResolvedValue([]),
}));

describe('Batch 4 Item 1: kie_upload parity (api.kie.ai, base64 JSON, 10 MB, MIME allowlist)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('uses api.kie.ai/api/file-base64-upload with base64 JSON, rejects non-MIME & >10MB, and never sends key to other hosts', async () => {
    const media = await import('../src/main/tools/media');
    const net = await import('../src/main/tools/net');
    expect(media.MAX_KIE_UPLOAD_BYTES).toBe(10 * 1024 * 1024);

    const ws = mkdtempSync(join(tmpdir(), 'sweet-kie4-'));
    writeFileSync(join(ws, 'photo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    writeFileSync(join(ws, 'bad.exe'), 'MZ');

    const fetchSpy = vi.spyOn(net, 'safeFetch').mockResolvedValue(
      new Response(JSON.stringify({ code: 200, data: { downloadUrl: 'https://cdn.kie.ai/photo.png' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }) as any
    );

    try {
      // 1) Refuses any host other than api.kie.ai WITHOUT calling safeFetch
      const evilRes = await media.kieUpload({ path: 'photo.png' }, ws, {
        apiUrl: 'https://evil.example.com/api/file-base64-upload',
        apiKey: 'secret-kie-key',
      });
      expect(evilRes.success).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();

      // 2) Rejects unsupported MIME (.exe)
      const mimeRes = await media.kieUpload({ path: 'bad.exe' }, ws, { apiKey: 'secret-kie-key' });
      expect(mimeRes.success).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();

      // 3) Valid PNG -> POSTs base64 JSON to https://api.kie.ai/api/file-base64-upload
      const okRes = await media.kieUpload({ path: 'photo.png' }, ws, { apiKey: 'secret-kie-key' });
      expect(okRes.success).toBe(true);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [calledUrl, calledInit] = fetchSpy.mock.calls[0];
      expect(String(calledUrl)).toBe('https://api.kie.ai/api/file-base64-upload');
      const parsedBody = JSON.parse(String((calledInit as any).body));
      expect(parsedBody.base64Data).toMatch(/^data:image\/png;base64,/);
      expect(typeof parsedBody.uploadPath).toBe('string');
      expect(parsedBody.fileName).toMatch(/\.png$/);
    } finally {
      fetchSpy.mockRestore();
      rmSync(ws, { recursive: true, force: true });
    }
  });
});

describe('Batch 4 Item 2: find_repos parity (Starwire searchRepos with query, skills_only, count)', () => {
  it('queries Starwire searchRepos with query, skills_only, count and formats results', async () => {
    const repos = await import('../src/main/tools/repos');
    const starwire = await import('../src/main/starwire');

    const searchSpy = vi.spyOn(starwire, 'searchRepos').mockResolvedValue([
      {
        repo: 'sweet/caption-skill',
        name: 'caption-skill',
        line: 'Auto captions for video',
        stars: 120,
        language: 'TypeScript',
        license: 'MIT',
        topics: ['skills'],
      } as any,
    ]);

    try {
      const res = await repos.findRepos({ query: 'captions', skills_only: true, count: 5 } as any, process.cwd());
      expect(res.success).toBe(true);
      expect(searchSpy).toHaveBeenCalledWith(
        expect.objectContaining({ q: 'captions', skillsOnly: true, limit: 5 })
      );
      expect(JSON.stringify(res.data)).toContain('sweet/caption-skill');
    } finally {
      searchSpy.mockRestore();
    }
  });
});

describe('Batch 4 Item 3: Default company ID "main", migration from "default-company", delete guard', () => {
  it('fresh config uses "main", migrates "default-company", and rejects deleting "main"', async () => {
    const cfg = await import('../src/main/config');
    const starter = cfg.getStarterData();
    expect(starter.companies[0].id).toBe('main');
    expect(starter.departments.every((d) => d.companyId === 'main')).toBe(true);
    expect(starter.agents.every((a) => a.companyId === 'main')).toBe(true);

    const oldCfg: any = {
      configVersion: 11,
      companies: [{ id: 'default-company', name: { ar: 'شركة', en: 'Co' }, departments: ['general'], createdAt: 'x', updatedAt: 'x' }],
      departments: [{ id: 'general', companyId: 'default-company', name: { ar: 'عام', en: 'General' }, agents: ['assistant'] }],
      agents: [{ id: 'assistant', companyId: 'default-company', tools: ['list_files'] }],
      providers: [],
      schedules: [{ id: 's1', companyId: 'default-company', name: 'S1', cron: '* * * * *', prompt: 'hi', enabled: true }],
      settings: { disabledTools: [] },
    };

    const migrated = (cfg as any).migrateDefaultCompanyId(oldCfg);
    expect(migrated.companies[0].id).toBe('main');
    expect(migrated.departments[0].companyId).toBe('main');
    expect(migrated.agents[0].companyId).toBe('main');
    expect(migrated.schedules[0].companyId).toBe('main');

    const delMain = (cfg as any).canDeleteCompany('main');
    expect(delMain.ok).toBe(false);
    expect((cfg as any).canDeleteCompany('co-custom').ok).toBe(true);
  });
});

describe('Batch 4 Item 4: Default agents have no hardcoded providerId/model; router picks from configured providers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('default agents have no hardcoded providerId/model, fails clearly with 0 providers, and uses single provider defaultModel', async () => {
    const cfg = await import('../src/main/config');
    const engine = await import('../src/main/engine');
    const providersMod = await import('../src/main/providers');

    const starter = cfg.getStarterData();
    for (const a of starter.agents) {
      expect(a.providerId).toBeUndefined();
      expect(a.model).toBeUndefined();
    }

    // 0 providers -> clear error asking user to add a provider
    const noProvRes = await engine.startRun(
      {
        emit: () => {},
        getState: () => ({
          companies: starter.companies,
          agents: starter.agents,
          providers: [],
          settings: { modelPolicy: 'smart' },
        }),
      },
      { companyId: 'main', prompt: 'hello', mode: 'chat', agentId: 'assistant' }
    );
    expect(noProvRes.ok).toBe(false);
    expect(noProvRes.error).toMatch(/add a provider|no.*provider/i);

    // 1 provider -> uses its defaultModel
    let usedModel = '';
    vi.spyOn(providersMod, 'adapterFor').mockReturnValue({
      createConversation: (opts: any) => {
        usedModel = opts.cfg.defaultModel;
        return {
          send: async () => ({ text: 'ok', toolCalls: [], usage: { input: 10, output: 5 } }),
        };
      },
    } as any);

    const oneProvRes = await engine.startRun(
      {
        emit: () => {},
        getState: () => ({
          companies: starter.companies,
          agents: starter.agents,
          providers: [{ id: 'custom-anth', name: 'Anthropic', type: 'anthropic', apiKey: 'k', defaultModel: 'claude-sonnet-5-5', isEnabled: true }],
          settings: { modelPolicy: 'smart' },
        }),
      },
      { companyId: 'main', prompt: 'hello', mode: 'chat', agentId: 'assistant' }
    );
    expect(oneProvRes.error).toBeUndefined();
    expect(oneProvRes.ok).toBe(true);
    expect(usedModel).toBe('claude-sonnet-5-5');
  });
});
