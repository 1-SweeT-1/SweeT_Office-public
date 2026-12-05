import { createServer } from 'node:http';

export function startMockProvider(initialConfig = {}) {
  let state = {
    mode: 'normal', // normal | hang | stall | delayed | 401 | 404 | 429 | 500 | malformed | early-close
    delayMs: 150,
    retryAfter: '12',
    actualModel: 'mock-actual-model',
    ...initialConfig,
  };

  const sockets = new Set();
  const server = createServer((req, res) => {
    const url = req.url || '/';

    if (url.endsWith('/models')) {
      if (state.mode === 'hang') return;
      if (state.mode === '401') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Invalid API key' } }));
        return;
      }
      if (state.mode === '404') {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Not found' } }));
        return;
      }
      if (state.mode === '429') {
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': String(state.retryAfter) });
        res.end(JSON.stringify({ error: { message: 'Too many requests' } }));
        return;
      }
      if (state.mode === '500') {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Internal server error' } }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'auto' }, { id: 'fusion' }, { id: state.actualModel }] }));
      return;
    }

    if (url.endsWith('/chat/completions')) {
      if (state.mode === 'hang') {
        return; // never responds
      }
      if (state.mode === '401') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Unauthorized sk-secret-should-be-scrubbed' } }));
        return;
      }
      if (state.mode === '429') {
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': String(state.retryAfter) });
        res.end(JSON.stringify({ error: { message: 'Rate limited' } }));
        return;
      }
      if (state.mode === '500') {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Server error' } }));
        return;
      }
      if (state.mode === 'malformed') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write('data: {not-valid-json}\n\n');
        res.end();
        return;
      }
      if (state.mode === 'early-close') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.end();
        return;
      }
      if (state.mode === 'stall') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ model: state.actualModel, choices: [{ delta: { content: 'First ' } }] })}\n\n`);
        return; // stalls after first token
      }
      if (state.mode === 'delayed') {
        setTimeout(() => {
          if (res.writableEnded || res.destroyed) return;
          res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          res.write(`data: ${JSON.stringify({ model: state.actualModel, choices: [{ delta: { content: 'Delayed OK' } }] })}\n\n`);
          res.write('data: [DONE]\n\n');
          res.end();
        }, state.delayMs);
        return;
      }

      // normal stream
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ model: state.actualModel, choices: [{ delta: { content: 'Hello ' } }] })}\n\n`);
      res.write(
        `data: ${JSON.stringify({
          model: state.actualModel,
          choices: [{ delta: { content: 'world' } }],
          usage: { prompt_tokens: 12, completion_tokens: 4 },
        })}\n\n`
      );
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  });

  server.on('connection', (sock) => {
    sockets.add(sock);
    sock.on('close', () => sockets.delete(sock));
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}/v1`,
        port: addr.port,
        setMode(next) {
          state = { ...state, ...next };
        },
        close() {
          for (const s of sockets) s.destroy();
          return new Promise((r) => server.close(() => r()));
        },
      });
    });
  });
}

if (process.argv[1] && process.argv[1].endsWith('mock-provider.mjs')) {
  const mode = process.argv[2] || 'normal';
  const srv = await startMockProvider({ mode });
  console.log(`Mock OpenAI-compatible provider (${mode}) listening at ${srv.baseUrl}`);
}
