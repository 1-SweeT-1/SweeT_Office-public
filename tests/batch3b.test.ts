import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync, readdirSync, readFileSync } from 'node:fs';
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

vi.mock('../src/main/router', () => ({
  chooseModel: vi.fn().mockResolvedValue({ providerId: 'p1', model: 'claude-opus-5-5' }),
  recordTask: vi.fn().mockResolvedValue(undefined),
  recordReview: vi.fn().mockResolvedValue(undefined),
  recordFailure: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../src/main/runs', () => ({
  saveRun: vi.fn().mockResolvedValue(undefined),
}));

describe('Batch 3B Item 1: kie_upload approval gating & details', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('requires approval on clean step even with autoApproveWrites=true, includes path/size/host, and asks again after untrusted read', async () => {
    const engine = await import('../src/main/engine');
    const providers = await import('../src/main/providers');
    const net = await import('../src/main/tools/net');
    vi.spyOn(net, 'safeFetch').mockResolvedValue(
      new Response(JSON.stringify({ data: { downloadUrl: 'https://kieai.redpandaai.co/test.png' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }) as any
    );

    const ws = mkdtempSync(join(tmpdir(), 'sweet-kie-gate-'));
    writeFileSync(join(ws, 'note.txt'), 'untrusted text', 'utf8');
    writeFileSync(join(ws, 'asset.png'), 'PNGDATA', 'utf8');

    const approvals: any[] = [];
    let turn = 0;
    vi.spyOn(providers, 'adapterFor').mockReturnValue({
      createConversation: () => ({
        send: async () => {
          turn++;
          if (turn === 1) {
            // Clean step -> kie_upload must still ask approval and show path, size, host
            return {
              text: '',
              toolCalls: [{ id: 'c1', type: 'function', function: { name: 'kie_upload', arguments: JSON.stringify({ path: 'asset.png' }) } }],
              usage: { input: 100, output: 20 },
            };
          }
          if (turn === 2) {
            // Untrusted read_file
            return {
              text: '',
              toolCalls: [{ id: 'c2', type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: 'note.txt' }) } }],
              usage: { input: 100, output: 20 },
            };
          }
          if (turn === 3) {
            // kie_upload after untrusted read -> must ask fresh approval even if allow-run was granted
            return {
              text: '',
              toolCalls: [{ id: 'c3', type: 'function', function: { name: 'kie_upload', arguments: JSON.stringify({ path: 'asset.png' }) } }],
              usage: { input: 100, output: 20 },
            };
          }
          return { text: 'done', toolCalls: [], usage: { input: 50, output: 10 } };
        },
      }),
    } as any);

    try {
      await engine.startRun(
        {
          emit: (event, data: any) => {
            if (event === 'approval') {
              approvals.push(data);
              const decision = approvals.length === 1 ? 'allow-run' : 'deny';
              queueMicrotask(() => {
                engine.respondApproval(data.id, decision);
              });
            }
          },
          getState: () => ({
            companies: [{ id: 'c1', name: 'Test' }],
            agents: [
              {
                id: 'a1',
                name: 'A1',
                companyId: 'c1',
                tools: ['read_file', 'kie_upload'],
                providerId: 'p1',
                model: 'claude-opus-5-5',
              },
            ],
            providers: [{ id: 'p1', name: 'Anthropic', kind: 'anthropic', apiKey: 'k', defaultModel: 'claude-opus-5-5', isEnabled: true }],
            settings: { workspaceDir: ws, autoApproveWrites: true, modelPolicy: 'smart' },
          }),
        },
        { companyId: 'c1', prompt: 'upload', mode: 'chat', agentId: 'a1' }
      );

      expect(approvals.length).toBe(2);
      expect(approvals[0].entityId).toBe('kie_upload');
      expect(approvals[0].details.path).toBe('asset.png');
      expect(approvals[0].details.size).toBe(7);
      expect(approvals[0].details.host).toBe('api.kie.ai');
      expect(approvals[1].entityId).toBe('kie_upload');
      expect(approvals[1].reason).toMatch(/untrusted/i);
    } finally {
      rmSync(ws, { recursive: true, force: true });
    }
  });
});

describe('Batch 3B Item 2: Tool ID migration & config version bump', () => {
  it('migrates old hyphenated tool IDs, drops unknown IDs with warning, bumps CONFIG_VERSION, and is idempotent', async () => {
    const cfg = await import('../src/main/config');
    expect(cfg.CONFIG_VERSION).toBeGreaterThanOrEqual(12);

    const warnings: string[] = [];
    const oldConfig: any = {
      configVersion: 11,
      companies: [],
      departments: [],
      agents: [
        {
          id: 'a1',
          tools: ['list-files', 'read-file', 'kie-upload', 'http-get', 'unknown-tool'],
        },
      ],
      providers: [],
      schedules: [],
      settings: {
        disabledTools: ['web-search', 'dns-lookup', 'bogus-tool'],
      },
    };

    const migrated = (cfg as any).migrateToolIds(oldConfig, (w: string) => warnings.push(w));
    expect(migrated.agents[0].tools).toEqual(['list_files', 'read_file', 'kie_upload']);
    expect(migrated.settings.disabledTools).toEqual(['web_search']);
    expect(warnings.length).toBeGreaterThan(0);

    // Idempotent on second run
    const warnings2: string[] = [];
    const migrated2 = (cfg as any).migrateToolIds(migrated, (w: string) => warnings2.push(w));
    expect(migrated2.agents[0].tools).toEqual(['list_files', 'read_file', 'kie_upload']);
    expect(migrated2.settings.disabledTools).toEqual(['web_search']);
    expect(warnings2.length).toBe(0);
  });
});

describe('Batch 3B Item 3: Anthropic price data & cache read cost', () => {
  it('exports exact PRICES, CACHE_READ_PRICES, PREFERRED_MODELS, PREFERRED_FAST_MODELS and computes exact cost for 3 models', async () => {
    const pb = await import('../src/main/pricebook');
    expect((pb as any).PRICES['claude-opus-5-5']).toEqual([4, 20]);
    expect((pb as any).PRICES['claude-sonnet-5-5']).toEqual([2, 10]);
    expect((pb as any).PRICES['claude-haiku-4-5']).toEqual([1, 5]);
    expect((pb as any).CACHE_READ_PRICES['claude-opus-5-5']).toBe(0.2);
    expect((pb as any).CACHE_READ_PRICES['claude-sonnet-5-5']).toBe(0.1);
    expect((pb as any).PREFERRED_MODELS.anthropic).toEqual([
      'claude-opus-5-5',
      'claude-sonnet-5-5',
      'claude-opus-5',
      'claude-sonnet-5',
    ]);
    expect((pb as any).PREFERRED_FAST_MODELS.anthropic).toEqual([
      'claude-sonnet-5-5',
      'claude-haiku-5-5',
      'claude-sonnet-5',
    ]);

    // 1) claude-opus-5-5: (1000*4 + 2000*0.2 + 500*20) / 1e6 = 0.0144
    expect(pb.estimateCost('anthropic', 'claude-opus-5-5', { input: 1000, output: 500, cacheRead: 2000 } as any)).toBeCloseTo(0.0144, 8);
    // 2) claude-sonnet-5-5: (500000*2 + 1000000*0.1 + 100000*10) / 1e6 = 2.1
    expect(pb.estimateCost('anthropic', 'claude-sonnet-5-5', { input: 500000, output: 100000, cacheRead: 1000000 } as any)).toBeCloseTo(2.1, 8);
    // 3) claude-haiku-4-5 (no explicit cache price -> 0.1 * input = 0.1): (100000*1 + 200000*0.1 + 50000*5) / 1e6 = 0.37
    expect(pb.estimateCost('anthropic', 'claude-haiku-4-5', { input: 100000, output: 50000, cacheRead: 200000 } as any)).toBeCloseTo(0.37, 8);
  });
});

describe('Batch 3B Item 4: Default agents & valid 17-tool names', () => {
  it('starter agents match original list and every agent tool exists in the 17-tool registry', async () => {
    const cfg = await import('../src/main/config');
    const engine = await import('../src/main/engine');
    const starter = cfg.getStarterData();
    const ids = starter.agents.map((a) => a.id);
    expect(ids).toEqual([
      'assistant',
      'ceo',
      'researcher',
      'analyst',
      'engineer',
      'designer',
      'writer',
      'marketer',
      'critic',
      'factchecker',
    ]);
    const allTools = new Set(Object.keys(engine.buildToolDefinitions({ id: 'any', tools: [] }, { settings: {} })));
    for (const agent of starter.agents) {
      for (const tool of agent.tools || []) {
        expect(allTools.has(tool)).toBe(true);
      }
    }
  });
});

describe('Batch 3B Item 6: Every IPC channel is referenced in renderer or documented', () => {
  it('all 50 CHANNELS are referenced in src/renderer/src or in DOCUMENTED_UNUSED_CHANNELS', async () => {
    const { CHANNELS } = await import('../src/shared/types');
    const rendererRoot = join(process.cwd(), 'src', 'renderer', 'src');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const ent of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, ent.name);
        if (ent.isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(ent.name)) files.push(p);
      }
    };
    walk(rendererRoot);
    const corpus = files.map((f) => readFileSync(f, 'utf8')).join('\n');

    const DOCUMENTED_UNUSED = new Set<string>([
      'autoAssignModels',
      // Any intentionally unused channels must be listed here with justification
    ]);

    const missing = CHANNELS.filter((ch) => !corpus.includes(ch) && !DOCUMENTED_UNUSED.has(ch));
    expect(missing).toEqual([]);
  });
});
