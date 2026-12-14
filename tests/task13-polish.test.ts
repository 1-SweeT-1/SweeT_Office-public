import { describe, it, expect, vi, afterEach } from 'vitest';
import { createServer } from 'http';
import { createConversation } from '../src/main/providers/openaiCompat';

describe('Task 13: Polish (502/503 transient retry)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('retries transient HTTP 502 and 503 responses and succeeds when upstream recovers', async () => {
    let calls = 0;
    const server = createServer((_req, res) => {
      calls += 1;
      if (calls === 1) {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Bad gateway' } }));
        return;
      }
      if (calls === 2) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Service unavailable' } }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          model: 'test-model',
          choices: [{ message: { role: 'assistant', content: 'RECOVERED_OK' } }],
          usage: { prompt_tokens: 5, completion_tokens: 2 },
        })
      );
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}/v1`;

    try {
      const conv = createConversation({
        cfg: { id: 'p', name: 'Test', type: 'openai', baseUrl, apiKey: 'k', defaultModel: 'auto' } as any,
        stream: false,
        firstTokenTimeoutMs: 5000,
        idleTimeoutMs: 5000,
      } as any);
      const result = await conv.send({ user: 'hello' });
      expect(calls).toBe(3);
      expect(result.text).toBe('RECOVERED_OK');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
