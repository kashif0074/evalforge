import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { EvalForge } from '../dist/index.js';

function startServer(handler) {
  return new Promise((resolve) => {
    const requests = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        requests.push({ headers: req.headers, body: JSON.parse(body || '{}') });
        handler(requests.length, res);
      });
    });
    server.listen(0, '127.0.0.1', () =>
      resolve({
        requests,
        url: `http://127.0.0.1:${server.address().port}`,
        stop: () => {
          server.closeAllConnections?.();
          server.close();
        },
      }),
    );
  });
}

const ok = (_n, res) => {
  res.writeHead(202, { 'content-type': 'application/json' });
  res.end('{"accepted":1,"duplicates":0}');
};

test('sends events with the api key', async () => {
  const s = await startServer(ok);
  const ef = new EvalForge({ apiKey: 'ef_live_x', baseUrl: s.url, flushIntervalMs: 60000 });
  ef.track({ name: 'chat', model: 'm', promptTokens: 1 });
  await ef.shutdown();
  assert.equal(s.requests.length, 1);
  assert.equal(s.requests[0].headers['x-api-key'], 'ef_live_x');
  assert.equal(s.requests[0].body.events[0].name, 'chat');
  s.stop();
});

test('retries a 500 and resends the SAME eventId', async () => {
  const s = await startServer((n, res) => {
    if (n === 1) {
      res.writeHead(500);
      res.end();
    } else ok(n, res);
  });
  const ef = new EvalForge({
    apiKey: 'k', baseUrl: s.url, flushIntervalMs: 60000, retryBaseDelayMs: 1,
  });
  ef.track({ name: 'chat' });
  await ef.shutdown();
  assert.equal(s.requests.length, 2);
  assert.equal(s.requests[0].body.events[0].eventId, s.requests[1].body.events[0].eventId);
  s.stop();
});

test('does not retry a 400 and reports it', async () => {
  const s = await startServer((_n, res) => {
    res.writeHead(400);
    res.end();
  });
  const errors = [];
  const ef = new EvalForge({
    apiKey: 'k', baseUrl: s.url, flushIntervalMs: 60000, onError: (e) => errors.push(e),
  });
  ef.track({ name: 'chat' });
  await ef.shutdown();
  assert.equal(s.requests.length, 1);
  assert.equal(errors.length, 1);
  s.stop();
});

test('trace records an error and re-throws it', async () => {
  const s = await startServer(ok);
  const ef = new EvalForge({ apiKey: 'k', baseUrl: s.url, flushIntervalMs: 60000 });
  await assert.rejects(
    ef.trace('chat', async () => { throw new Error('rate limit'); }),
    /rate limit/,
  );
  await ef.shutdown();
  const event = s.requests[0].body.events[0];
  assert.equal(event.status, 'error');
  assert.equal(event.error, 'rate limit');
  s.stop();
});

test('trims oversized fields so the batch is not rejected', async () => {
  const s = await startServer(ok);
  const ef = new EvalForge({ apiKey: 'k', baseUrl: s.url, flushIntervalMs: 60000 });
  ef.track({ name: 'chat', input: 'x'.repeat(10000) });
  await ef.shutdown();
  assert.equal(s.requests[0].body.events[0].input.length, 5000);
  s.stop();
});

test('an unreachable server never throws into the app', async () => {
  const errors = [];
  const ef = new EvalForge({
    apiKey: 'k', baseUrl: 'http://127.0.0.1:1', flushIntervalMs: 60000,
    maxRetries: 1, retryBaseDelayMs: 1, onError: (e) => errors.push(e),
  });
  ef.track({ name: 'chat' });
  await ef.shutdown(); // must resolve, not reject
  assert.equal(errors.length, 1);
});