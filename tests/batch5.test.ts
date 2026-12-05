import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-expect-error untyped mjs helper
import { startMockProvider } from '../scripts/mock-provider.mjs';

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

describe('Batch 5 Items C, E, F: Mock provider timeouts, errors, cancel, logger, and FreeLLMAPI', () => {
  let srv: any;

  beforeEach(async () => {
    srv = await startMockProvider({ mode: 'normal' });
  });

  afterEach(async () => {
    if (srv) await srv.close();
  });

  it('openaiCompat: handles normal stream (with actualModel & timing), delayed under/over first-token timeout, stall idle timeout, cancel, 401/429/500, malformed, early-close', async () => {
    const openaiCompat = await import('../src/main/providers/openaiCompat');

    // 1) Normal stream
    const conv = openaiCompat.createConversation({
      cfg: { id: 'freellmapi', name: 'FreeLLMAPI', type: 'openai', baseUrl: srv.baseUrl, apiKey: 'k', defaultModel: 'auto', local: true } as any,
      stream: true,
      firstTokenTimeoutMs: 500,
      idleTimeoutMs: 500,
    } as any);
    const ok = await conv.send({ user: 'hi' });
    expect(ok.text).toBe('Hello world');
    expect((ok as any).actualModel).toBe('mock-actual-model');
    expect(typeof (ok as any).ttftMs).toBe('number');
    expect(typeof (ok as any).durationMs).toBe('number');

    // 2) Delayed just under timeout -> succeeds
    srv.setMode({ mode: 'delayed', delayMs: 40 });
    const convUnder = openaiCompat.createConversation({
      cfg: { id: 'p', name: 'Local', type: 'openai', baseUrl: srv.baseUrl, apiKey: 'k', defaultModel: 'auto' } as any,
      stream: true,
      firstTokenTimeoutMs: 300,
      idleTimeoutMs: 300,
    } as any);
    const underRes = await convUnder.send({ user: 'hi' });
    expect(underRes.text).toBe('Delayed OK');

    // 3) Delayed just over timeout -> fails cleanly
    srv.setMode({ mode: 'delayed', delayMs: 250 });
    const convOver = openaiCompat.createConversation({
      cfg: { id: 'p', name: 'Local', type: 'openai', baseUrl: srv.baseUrl, apiKey: 'k', defaultModel: 'auto' } as any,
      stream: true,
      firstTokenTimeoutMs: 60,
      idleTimeoutMs: 300,
    } as any);
    await expect(convOver.send({ user: 'hi' })).rejects.toThrow(/no response|timed out/i);

    // 4) Hang -> first-token timeout fires
    srv.setMode({ mode: 'hang' });
    const convHang = openaiCompat.createConversation({
      cfg: { id: 'p', name: 'Local', type: 'openai', baseUrl: srv.baseUrl, apiKey: 'k', defaultModel: 'auto' } as any,
      stream: true,
      firstTokenTimeoutMs: 60,
      idleTimeoutMs: 300,
    } as any);
    await expect(convHang.send({ user: 'hi' })).rejects.toThrow(/no response|timed out/i);

    // 5) Stall -> idle timeout fires
    srv.setMode({ mode: 'stall' });
    const convStall = openaiCompat.createConversation({
      cfg: { id: 'p', name: 'Local', type: 'openai', baseUrl: srv.baseUrl, apiKey: 'k', defaultModel: 'auto' } as any,
      stream: true,
      firstTokenTimeoutMs: 300,
      idleTimeoutMs: 60,
    } as any);
    await expect(convStall.send({ user: 'hi' })).rejects.toThrow(/stalled|idle|timed out/i);

    // 6) Cancel mid-stream -> aborts cleanly
    srv.setMode({ mode: 'stall' });
    const ac = new AbortController();
    const convCancel = openaiCompat.createConversation({
      cfg: { id: 'p', name: 'Local', type: 'openai', baseUrl: srv.baseUrl, apiKey: 'k', defaultModel: 'auto' } as any,
      stream: true,
      firstTokenTimeoutMs: 2000,
      idleTimeoutMs: 2000,
    } as any);
    setTimeout(() => ac.abort(), 40);
    await expect((convCancel.send as any)({ user: 'hi', signal: ac.signal })).rejects.toThrow(/cancel|abort/i);

    // 7) 401, 429 (with Retry-After), 500, malformed, early-close
    srv.setMode({ mode: '401' });
    await expect(conv.send({ user: 'hi' })).rejects.toThrow(/401|auth/i);

    srv.setMode({ mode: '429', retryAfter: '17' });
    await expect(conv.send({ user: 'hi' })).rejects.toThrow(/429.*17|retry-after.*17/i);

    srv.setMode({ mode: '500' });
    await expect(conv.send({ user: 'hi' })).rejects.toThrow(/500|server/i);

    srv.setMode({ mode: 'malformed' });
    await expect(conv.send({ user: 'hi' })).rejects.toThrow(/malformed|invalid/i);

    srv.setMode({ mode: 'early-close' });
    await expect(conv.send({ user: 'hi' })).rejects.toThrow(/closed|empty/i);
  });

  it('Item F: testConnection distinguishes ECONNREFUSED, timeout, 401, 404, 429 (retry-after), 5xx, and freellmapi preset has 3001 + editableBaseUrl', async () => {
    const openaiCompat = await import('../src/main/providers/openaiCompat');
    const catalog = await import('../src/main/providers/catalog');

    const freellm = catalog.presetById('freellmapi') as any;
    expect(freellm.baseUrl).toBe('http://localhost:3001/v1');
    expect(freellm.editableBaseUrl).toBe(true);

    srv.setMode({ mode: '401' });
    await expect(openaiCompat.testConnection({ id: 'p', name: 'FreeLLMAPI', type: 'openai', baseUrl: srv.baseUrl, apiKey: 'k' })).rejects.toThrow(/401|key/i);

    srv.setMode({ mode: '404' });
    await expect(openaiCompat.testConnection({ id: 'p', name: 'FreeLLMAPI', type: 'openai', baseUrl: srv.baseUrl, apiKey: 'k' })).rejects.toThrow(/404|path/i);

    srv.setMode({ mode: '429', retryAfter: '25' });
    await expect(openaiCompat.testConnection({ id: 'p', name: 'FreeLLMAPI', type: 'openai', baseUrl: srv.baseUrl, apiKey: 'k' })).rejects.toThrow(/429.*25|retry-after.*25/i);

    srv.setMode({ mode: '500' });
    await expect(openaiCompat.testConnection({ id: 'p', name: 'FreeLLMAPI', type: 'openai', baseUrl: srv.baseUrl, apiKey: 'k' })).rejects.toThrow(/500|server/i);

    // Closed port -> connection refused message
    const closedPort = srv.port;
    await srv.close();
    srv = null;
    await expect(
      openaiCompat.testConnection({ id: 'p', name: 'FreeLLMAPI', type: 'openai', baseUrl: `http://127.0.0.1:${closedPort}/v1`, apiKey: 'k' })
    ).rejects.toThrow(/cannot reach|connection refused/i);
  });

  it('Item E: logger scrubs secrets and rotates max 5 files', async () => {
    const logger = await import('../src/main/logger');
    const dir = mkdtempSync(join(tmpdir(), 'sweet-log-'));
    try {
      const logFile = join(dir, 'app.log');
      for (let i = 0; i < 20; i++) {
        (logger as any).writeAppLog(
          { level: 'error', event: 'provider_error', provider: 'FreeLLMAPI', message: `Failed with sk-supersecretkey1234567890 item ${i}` },
          { logDir: dir, maxBytes: 250, maxFiles: 5, secrets: ['sk-supersecretkey1234567890'] }
        );
      }
      expect(existsSync(logFile)).toBe(true);
      const files = readdirSync(dir).filter((f) => f.startsWith('app.log'));
      expect(files.length).toBeLessThanOrEqual(5);
      const content = files.map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
      expect(content).not.toContain('sk-supersecretkey1234567890');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('Item C i18n: status translator never returns raw internal status strings in Arabic', async () => {
    const statusMod = await import('../src/shared/runtime-status');
    for (const st of ['running', 'done', 'completed', 'error', 'failed', 'awaiting', 'denied', 'cancelled']) {
      const ar = (statusMod as any).translateStatus(st, 'ar');
      const en = (statusMod as any).translateStatus(st, 'en');
      expect(ar).toBeTruthy();
      expect(en).toBeTruthy();
      expect(ar).not.toBe(st);
    }
  });
});
