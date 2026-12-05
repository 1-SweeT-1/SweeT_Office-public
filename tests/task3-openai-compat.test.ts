import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import http from 'node:http';
import { createConversation } from '../src/main/providers/openaiCompat';

describe('Task 3: openaiCompat streaming tool-call loop and parallel tool calls', () => {
  let server: http.Server | null = null;
  let baseUrl = '';
  let turnHandler: (turn: number, body: any, res: http.ServerResponse) => void = () => {};
  let turnCount = 0;

  beforeEach(async () => {
    turnCount = 0;
    server = http.createServer((req, res) => {
      let bodyStr = '';
      req.on('data', (c) => { bodyStr += c; });
      req.on('end', () => {
        if (req.url === '/v1/chat/completions') {
          turnCount += 1;
          const body = JSON.parse(bodyStr || '{}');
          turnHandler(turnCount, body, res);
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
  });

  it('clears toolCalls between turns: Turn 1 returns tool call, Turn 2 returns text only with toolCalls undefined', async () => {
    turnHandler = (turn, _body, res) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      if (turn === 1) {
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'read_file', arguments: '{"path":"a.txt"}' } }] } }] })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      } else {
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'All done.' } }] })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      }
    };

    const conv = createConversation({
      cfg: { id: 'mock', name: 'Mock', type: 'openai', baseUrl, apiKey: 'k', defaultModel: 'gpt-4o' },
      systemPrompt: 'sys',
      stream: true,
    });

    const r1 = await conv.send({ user: 'Step 1' });
    expect(r1.toolCalls).toHaveLength(1);
    expect(r1.toolCalls?.[0].function.name).toBe('read_file');

    const r2 = await conv.send({ user: 'Tool output: hello' });
    expect(r2.text).toBe('All done.');
    expect(r2.toolCalls).toBeUndefined();
  });

  it('accumulates 2 parallel streaming tool calls with chunked arguments by index without mixing', async () => {
    turnHandler = (_turn, _body, res) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_a', type: 'function', function: { name: 'read_file', arguments: '{"path":' } }] } }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 1, id: 'call_b', type: 'function', function: { name: 'list_files', arguments: '{"dir":' } }] } }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"a.txt"}' } }] } }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 1, function: { arguments: '"."}' } }] } }] })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    };

    const conv = createConversation({
      cfg: { id: 'mock', name: 'Mock', type: 'openai', baseUrl, apiKey: 'k', defaultModel: 'gpt-4o' },
      systemPrompt: 'sys',
      stream: true,
    });

    const r = await conv.send({ user: 'Do two things' });
    expect(r.toolCalls).toHaveLength(2);
    expect(r.toolCalls?.[0]).toEqual({
      id: 'call_a',
      type: 'function',
      function: { name: 'read_file', arguments: '{"path":"a.txt"}' },
    });
    expect(r.toolCalls?.[1]).toEqual({
      id: 'call_b',
      type: 'function',
      function: { name: 'list_files', arguments: '{"dir":"."}' },
    });
  });
});
