import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('Task 5: Approval timeout, logging, details, localization, and repeated-deny cap', () => {
  let tempDir: string;
  let prevDataDir: string | undefined;

  beforeEach(() => {
    prevDataDir = process.env.SWEET_DATA_DIR;
    tempDir = mkdtempSync(join(tmpdir(), 'sweet-task5-'));
    process.env.SWEET_DATA_DIR = tempDir;
    vi.resetModules();
  });

  afterEach(() => {
    vi.useRealTimers();
    if (prevDataDir === undefined) delete process.env.SWEET_DATA_DIR;
    else process.env.SWEET_DATA_DIR = prevDataDir;
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('logs approval_timed_out and emits timedOut: true when approval expires', async () => {
    vi.useFakeTimers();
    const { requestApproval, APPROVAL_TIMEOUT_MS } = await import('../src/main/engine');
    const { getLogsDir } = await import('../src/main/logger');
    const events: Array<{ type: string; data: any }> = [];
    const host = {
      emit: (type: string, data: any) => events.push({ type, data }),
      getState: () => ({ companies: [], agents: [], providers: [], settings: {} }),
    };

    const p = requestApproval(host, {
      type: 'tool',
      entityId: 'write_file',
      agentId: 'writer-1',
      runId: 'run-timeout-1',
      reason: 'Approval required to run write_file',
    });

    await vi.advanceTimersByTimeAsync(APPROVAL_TIMEOUT_MS + 50);
    const decision = await p;
    expect(decision).toBe('deny');

    const dismiss = events.find((e) => e.type === 'approval-dismiss');
    expect(dismiss?.data?.timedOut).toBe(true);

    const logText = readFileSync(join(getLogsDir(), 'app.log'), 'utf8');
    expect(logText).toContain('"event":"approval_timed_out"');
    expect(logText).toContain('"agentId":"writer-1"');
    expect(logText).toContain('"tool":"write_file"');
  });

  it('populates write_file readable details (path, size, preview), localizes reason for ar, logs agentId+tool, and caps repeated denied writes', async () => {
    const { executeToolCall, respondApproval } = await import('../src/main/engine');
    const { getLogsDir } = await import('../src/main/logger');
    const events: Array<{ type: string; data: any }> = [];
    const wsDir = join(tempDir, 'workspace');
    mkdirSync(wsDir, { recursive: true });
    const host = {
      emit: (type: string, data: any) => {
        events.push({ type, data });
        if (type === 'approval' && data?.id) {
          setTimeout(() => void respondApproval(data.id, 'deny'), 5);
        }
      },
      getState: () => ({
        companies: [{ id: 'main', name: { ar: 'الرئيسية', en: 'Main' }, departments: ['general'] }],
        agents: [{ id: 'writer-1', name: 'Writer', role: 'specialist', systemPrompt: 'Write', tools: ['write_file'] }],
        providers: [],
        settings: { workspaceDir: wsDir, defaultWorkspace: wsDir, language: 'ar' },
      }),
    };

    const content = 'A'.repeat(450);
    const ctx = {
      runId: 'run-write-1',
      companyId: 'main',
      agentId: 'writer-1',
      workspaceDir: wsDir,
      host,
      state: host.getState(),
      secrets: [],
    };

    const call = {
      id: 'call-write-1',
      type: 'function' as const,
      function: {
        name: 'write_file',
        arguments: JSON.stringify({ path: 'notes/out.txt', content }),
      },
    };
    const r1 = await executeToolCall(call, ctx as any);
    expect(r1.ok).toBe(false);

    const reqEvent = events.find((e) => e.type === 'approval');
    expect(reqEvent).toBeTruthy();
    expect(reqEvent!.data.details.path).toBe(join(wsDir, 'notes', 'out.txt'));
    expect(reqEvent!.data.details.size).toBe(450);
    expect(reqEvent!.data.details.preview).toBe('A'.repeat(300));
    expect(reqEvent!.data.reason).toMatch(/موافقة|write_file/);

    const logText = readFileSync(join(getLogsDir(), 'app.log'), 'utf8');
    expect(logText).toContain('"agentId":"writer-1"');
    expect(logText).toContain('"tool":"write_file"');

    // Second identical denied write increments count to 2; 3rd must not prompt again
    await executeToolCall(call, ctx as any);
    const approvalsBefore3rd = events.filter((e) => e.type === 'approval').length;
    const r3 = await executeToolCall(call, ctx as any);
    const approvalsAfter3rd = events.filter((e) => e.type === 'approval').length;
    expect(r3.ok).toBe(false);
    expect(approvalsAfter3rd).toBe(approvalsBefore3rd);
  });
});
