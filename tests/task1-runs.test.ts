import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, existsSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer, type Server } from 'node:http';

describe('Task 1: Runs persistence on fresh SWEET_DATA_DIR, self-healing index, and restart', () => {
  let tempDir = '';
  let prevDataDir: string | undefined;
  let server: Server | null = null;
  let baseUrl = '';
  let mode: 'ok' | 'slow' | 'error' = 'ok';

  beforeEach(async () => {
    prevDataDir = process.env.SWEET_DATA_DIR;
    tempDir = mkdtempSync(join(tmpdir(), 'sweet-task1-'));
    process.env.SWEET_DATA_DIR = tempDir;
    mode = 'ok';

    server = createServer((req, res) => {
      if (req.url?.endsWith('/chat/completions')) {
        if (mode === 'error') {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: 'Server error' } }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        if (mode === 'slow') {
          setTimeout(() => {
            if (!res.writableEnded) {
              res.write(`data: ${JSON.stringify({ model: 'gpt-4o', choices: [{ delta: { content: 'late' } }] })}\n\n`);
              res.write('data: [DONE]\n\n');
              res.end();
            }
          }, 500);
          return;
        }
        res.write(`data: ${JSON.stringify({ model: 'gpt-4o', choices: [{ delta: { content: 'Done!' } }] })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      } else {
        res.writeHead(404);
        res.end();
      }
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

  function makeHost(extraSettings: Record<string, unknown> = {}) {
    return {
      emit: () => {},
      getState: () => ({
        companies: [{ id: 'main', name: { ar: 'الرئيسية', en: 'Main' }, departments: ['general'] }],
        agents: [{ id: 'assistant', name: 'Assistant', role: 'specialist', systemPrompt: 'Help', tools: [] }],
        providers: [
          { id: 'mock', name: 'Mock', kind: 'openai-compat', baseUrl, apiKey: 'test', defaultModel: 'gpt-4o', isEnabled: true },
        ],
        settings: { workspaceDir: tempDir, defaultWorkspace: tempDir, ...extraSettings },
      }),
    };
  }

  it('1a & 1b: persists completed, cancelled, and failed runs on empty dir with no runs/ folder, self-heals corrupt index.json, and survives restart', async () => {
    expect(existsSync(join(tempDir, 'runs'))).toBe(false);

    const { startRun, cancelRun } = await import('../src/main/engine');
    const { listRuns, getRun } = await import('../src/main/runs');

    // 1. Completed run
    const resOk = await startRun(makeHost(), { companyId: 'main', mode: 'chat', prompt: 'First completed prompt for title' });
    expect(resOk.ok).toBe(true);
    const completedId = resOk.runId!;

    // Wait briefly for async executeRun if startRun returned on run_start
    for (let i = 0; i < 30; i++) {
      if (existsSync(join(tempDir, 'runs', `${completedId}.json`))) break;
      await new Promise((r) => setTimeout(r, 30));
    }

    expect(existsSync(join(tempDir, 'runs', `${completedId}.json`))).toBe(true);
    expect(existsSync(join(tempDir, 'runs', 'index.json'))).toBe(true);

    // 2. Cancelled run
    mode = 'slow';
    let cancelId = '';
    const hostCancel = {
      ...makeHost(),
      emit: (ev: string, data: any) => {
        if (ev === 'run_start' && data?.runId) {
          cancelId = data.runId;
          setTimeout(() => void cancelRun(data.runId), 20);
        }
      },
    };
    await startRun(hostCancel, { companyId: 'main', mode: 'chat', prompt: 'Cancelled prompt' });
    expect(cancelId).toBeTruthy();
    for (let i = 0; i < 30; i++) {
      const r = await getRun(cancelId);
      if (r && r.status === 'cancelled') break;
      await new Promise((r) => setTimeout(r, 30));
    }
    expect((await getRun(cancelId))?.status).toBe('cancelled');

    // 3. Failed run
    mode = 'error';
    let failId = '';
    const hostFail = {
      ...makeHost(),
      emit: (ev: string, data: any) => {
        if (ev === 'run_start' && data?.runId) failId = data.runId;
      },
    };
    await startRun(hostFail, { companyId: 'main', mode: 'chat', prompt: 'Failed prompt' });
    expect(failId).toBeTruthy();
    for (let i = 0; i < 30; i++) {
      const r = await getRun(failId);
      if (r && r.status === 'failed') break;
      await new Promise((r) => setTimeout(r, 30));
    }
    expect((await getRun(failId))?.status).toBe('failed');

    const listed = await listRuns('main');
    expect(listed.map((r) => r.id)).toEqual(expect.arrayContaining([completedId, cancelId, failId]));

    // Self-heal when runs/index.json is corrupt or missing
    writeFileSync(join(tempDir, 'runs', 'index.json'), '{CORRUPT_JSON', 'utf8');
    const healed = await listRuns('main');
    expect(healed.map((r) => r.id)).toEqual(expect.arrayContaining([completedId, cancelId, failId]));
    const rebuiltIndex = JSON.parse(readFileSync(join(tempDir, 'runs', 'index.json'), 'utf8'));
    expect(rebuiltIndex[completedId]).toBe('main');

    // 1b. Simulate app restart by resetting modules
    vi.resetModules();
    const { listRuns: listAfterRestart, getRun: getAfterRestart } = await import('../src/main/runs');
    const restartedList = await listAfterRestart('main');
    expect(restartedList.length).toBeGreaterThanOrEqual(3);
    expect((await getAfterRestart(completedId))?.prompt).toBe('First completed prompt for title');
  });
});
