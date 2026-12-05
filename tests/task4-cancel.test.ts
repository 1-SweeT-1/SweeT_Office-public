import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('Task 4: Aborted runCompany/runCouncil status and renderer isRunning recovery', () => {
  let tempDir: string;
  let prevDataDir: string | undefined;
  let server: http.Server | null = null;
  let baseUrl = '';

  beforeEach(async () => {
    prevDataDir = process.env.SWEET_DATA_DIR;
    tempDir = mkdtempSync(join(tmpdir(), 'sweet-task4-'));
    process.env.SWEET_DATA_DIR = tempDir;
    vi.resetModules();

    server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        if (req.url === '/v1/chat/completions') {
          res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Worker output' } }] })}\n\n`);
          res.write('data: [DONE]\n\n');
          res.end();
        } else {
          res.writeHead(404);
          res.end();
        }
      });
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}/v1`;
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((r) => server!.close(() => r()));
      server = null;
    }
    if (prevDataDir === undefined) delete process.env.SWEET_DATA_DIR;
    else process.env.SWEET_DATA_DIR = prevDataDir;
    rmSync(tempDir, { recursive: true, force: true });
  });

  function makeHost(events: Array<{ type: string; data: any }>, abortAfterEventCount?: number, cancelFn?: (id: string) => Promise<boolean>) {
    let runId = '';
    return {
      emit: (type: string, data: any) => {
        events.push({ type, data });
        if (type === 'run_start' && data?.runId) runId = data.runId;
        if (abortAfterEventCount && events.length === abortAfterEventCount && runId && cancelFn) {
          void cancelFn(runId);
        }
      },
      getState: () => ({
        companies: [{ id: 'main', name: { ar: 'الرئيسية', en: 'Main' }, departments: ['general'] }],
        agents: [
          { id: 'lead', name: 'Lead', role: 'lead', systemPrompt: 'Lead', tools: [] },
          { id: 'w1', name: 'Worker 1', role: 'specialist', systemPrompt: 'Work', tools: [] },
          { id: 'w2', name: 'Worker 2', role: 'specialist', systemPrompt: 'Work', tools: [] },
        ],
        providers: [
          { id: 'mock', name: 'Mock', kind: 'openai-compat', baseUrl, apiKey: 'k', defaultModel: 'gpt-4o', isEnabled: true },
        ],
        settings: { workspaceDir: tempDir, defaultWorkspace: tempDir, critiqueRounds: 0 },
      }),
    };
  }

  it('aborted runCompany persists status=cancelled and never emits run_complete with status=running', async () => {
    const { startRun, cancelRun } = await import('../src/main/engine');
    const { getRun } = await import('../src/main/runs');

    const events: Array<{ type: string; data: any }> = [];
    const host = makeHost(events, 2, cancelRun);
    await startRun(host, { companyId: 'main', mode: 'company', prompt: 'Build a feature' });

    const runId = events.find((e) => e.type === 'run_start')?.data?.runId;
    expect(runId).toBeTruthy();

    const completedWithRunning = events.find((e) => e.type === 'run_complete' && e.data?.run?.status === 'running');
    expect(completedWithRunning).toBeUndefined();
    expect(events.some((e) => e.type === 'run_failed')).toBe(true);

    const saved = await getRun(runId);
    expect(saved?.status).toBe('cancelled');
  });

  it('aborted runCouncil persists status=cancelled and never emits run_complete with status=running', async () => {
    const { startRun, cancelRun } = await import('../src/main/engine');
    const { getRun } = await import('../src/main/runs');

    const events: Array<{ type: string; data: any }> = [];
    const host = makeHost(events, 2, cancelRun);
    await startRun(host, { companyId: 'main', mode: 'council', prompt: 'Discuss architecture' });

    const runId = events.find((e) => e.type === 'run_start')?.data?.runId;
    expect(runId).toBeTruthy();

    const completedWithRunning = events.find((e) => e.type === 'run_complete' && e.data?.run?.status === 'running');
    expect(completedWithRunning).toBeUndefined();
    expect(events.some((e) => e.type === 'run_failed')).toBe(true);

    const saved = await getRun(runId);
    expect(saved?.status).toBe('cancelled');
  });

  it('renderer runStore recovers stuck isRunning state when backend isRunActive is false', async () => {
    (globalThis as any).window = {
      api: {
        listRuns: vi.fn(async () => ({
          ok: true,
          value: [
            {
              id: 'stuck-run',
              companyId: 'main',
              mode: 'company',
              status: 'cancelled',
              steps: [],
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:01:00.000Z',
            },
          ],
        })),
        isRunActive: vi.fn(async () => ({ ok: true, value: false })),
      },
    };

    const { useRunStore } = await import('../src/renderer/src/store/runStore');
    useRunStore.setState({
      isRunning: true,
      activeRun: {
        id: 'stuck-run',
        companyId: 'main',
        mode: 'company',
        status: 'running',
        steps: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      } as any,
    });

    await useRunStore.getState().loadRuns('main');
    expect(useRunStore.getState().isRunning).toBe(false);
    expect(useRunStore.getState().activeRun).toBeNull();
  });

  it('aborted runChain persists status=cancelled and never emits run_complete with status=running', async () => {
    const { startRun, cancelRun } = await import('../src/main/engine');
    const { getRun } = await import('../src/main/runs');

    const events: Array<{ type: string; data: any }> = [];
    const host = makeHost(events, 2, cancelRun);
    await startRun(host, { companyId: 'main', mode: 'chain', prompt: 'Chain task' });

    const runId = events.find((e) => e.type === 'run_start')?.data?.runId;
    expect(runId).toBeTruthy();
    expect(events.find((e) => e.type === 'run_complete' && e.data?.run?.status === 'running')).toBeUndefined();
    expect(events.some((e) => e.type === 'run_failed')).toBe(true);
    expect((await getRun(runId))?.status).toBe('cancelled');
  });

  it('real preload exposes window.api.isRunActive without adding to CHANNELS, and runStore.loadRuns recovers using it', async () => {
    const { CHANNELS } = await import('../src/shared/types');
    expect(CHANNELS.length).toBe(50);

    let exposedApi: any = null;
    vi.doMock('electron', () => ({
      contextBridge: {
        exposeInMainWorld: (_name: string, api: any) => {
          exposedApi = api;
        },
      },
      ipcRenderer: {
        invoke: vi.fn(async (ch: string, _arg: any) => {
          if (ch === 'isRunActive') return { ok: true, value: false };
          if (ch === 'listRuns') return { ok: true, value: [] };
          return { ok: true, value: null };
        }),
        on: vi.fn(),
        off: vi.fn(),
      },
    }));

    await import('../src/preload/index');
    expect(typeof exposedApi?.isRunActive).toBe('function');

    (globalThis as any).window = { api: exposedApi };
    const { useRunStore } = await import('../src/renderer/src/store/runStore');
    useRunStore.setState({
      isRunning: true,
      activeRun: {
        id: 'stuck-preload-run',
        companyId: 'main',
        mode: 'chat',
        status: 'running',
        steps: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      } as any,
    });

    await useRunStore.getState().loadRuns('main');
    expect(useRunStore.getState().isRunning).toBe(false);
    expect(useRunStore.getState().activeRun).toBeNull();
    vi.doUnmock('electron');
  });
});
