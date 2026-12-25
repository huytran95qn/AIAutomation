import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import WebSocket from 'ws';
import { createDemoServer } from '../src/index.js';

const origin = 'http://localhost:5173';
const initial = { selection: 'sun', source: 'device-a', revision: 0 };

async function fixture(t) {
  const demo = createDemoServer({ port: 0 });
  const address = await demo.listen();
  const clients = new Set();
  t.after(async () => {
    for (const client of clients) client.terminate();
    await demo.close();
  });
  return {
    base: `http://127.0.0.1:${address.port}`,
    ws: `ws://127.0.0.1:${address.port}/ws`,
    clients,
  };
}

function connect(url, clients, options = {}) {
  const client = new WebSocket(url, options);
  clients.add(client);
  const queued = [];
  const waiting = [];
  client.on('message', (data) => {
    const value = JSON.parse(data.toString());
    if (waiting.length) waiting.shift()(value);
    else queued.push(value);
  });
  const opened = new Promise((resolve, reject) => {
    client.once('open', resolve);
    client.once('error', reject);
  });
  return {
    client,
    opened,
    next() {
      if (queued.length) return Promise.resolve(queued.shift());
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Timed out waiting for WebSocket message')), 2_000);
        waiting.push((value) => {
          clearTimeout(timer);
          resolve(value);
        });
      });
    },
  };
}

function post(base, body, headers = {}) {
  return fetch(`${base}/api/selection`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

test('broadcasts updates to both clients and a late subscriber receives current state', async (t) => {
  const { base, ws, clients } = await fixture(t);
  const first = connect(ws, clients, { origin });
  await first.opened;
  assert.deepEqual(await first.next(), initial);

  const second = connect(ws, clients);
  await second.opened;
  assert.deepEqual(await first.next(), initial);
  assert.deepEqual(await second.next(), initial);

  const response = await post(base, { selection: 'moon', source: 'device-b' }, { origin });
  const updated = { selection: 'moon', source: 'device-b', revision: 1 };
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), origin);
  assert.deepEqual(await response.json(), updated);
  assert.deepEqual(await first.next(), updated);
  assert.deepEqual(await second.next(), updated);
  assert.deepEqual(await (await fetch(`${base}/api/state`)).json(), updated);

  const late = connect(ws, clients);
  await late.opened;
  assert.deepEqual(await late.next(), updated);
  assert.deepEqual(await first.next(), updated);
  assert.deepEqual(await second.next(), updated);
});

test('rejects invalid HTTP requests without changing state', async (t) => {
  const { base } = await fixture(t);
  assert.deepEqual(await (await fetch(`${base}/api/state`)).json(), initial);

  const invalid = [
    ['{', {}, 400],
    ['null', {}, 400],
    [{ selection: 'planet', source: 'device-a' }, {}, 400],
    [{ selection: 'sun', source: 'device-c' }, {}, 400],
    [{ selection: 'sun' }, {}, 400],
    [{ selection: 'sun', source: 'device-a' }, { 'content-type': 'text/plain' }, 415],
    [{ selection: 'sun', source: 'device-a' }, { origin: 'http://localhost:8080' }, 403],
    ['x'.repeat(8193), {}, 413],
  ];
  for (const [body, headers, status] of invalid) {
    const response = await post(base, body, headers);
    assert.equal(response.status, status);
    await response.arrayBuffer();
  }
  assert.deepEqual(await (await fetch(`${base}/api/state`)).json(), initial);

  const preflight = await fetch(`${base}/api/selection`, {
    method: 'OPTIONS',
    headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
  assert.equal(preflight.headers.get('access-control-allow-methods'), 'POST');
  assert.equal((await fetch(`${base}/api/state`, { headers: { origin: 'null' } })).status, 403);
  assert.equal((await fetch(`${base}/api/selection`, {
    method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'DELETE' },
  })).status, 403);
});

test('limits chunked request bodies and rejects inappropriate WebSocket origins', async (t) => {
  const { base, ws, clients } = await fixture(t);
  const status = await new Promise((resolve, reject) => {
    const req = http.request(`${base}/api/selection`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
    }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.write('x'.repeat(4096));
    req.end('x'.repeat(4097));
  });
  assert.equal(status, 413);

  const rejected = new WebSocket(ws, { origin: 'https://evil.example' });
  clients.add(rejected);
  rejected.on('error', () => {});
  const wsStatus = await new Promise((resolve, reject) => {
    rejected.once('unexpected-response', (_request, response) => {
      response.resume();
      resolve(response.statusCode);
    });
    rejected.once('open', () => reject(new Error('Disallowed origin connected')));
    rejected.once('error', reject);
  });
  assert.equal(wsStatus, 403);
  rejected.terminate();
  assert.deepEqual(await (await fetch(`${base}/api/state`)).json(), initial);
});

test('concurrent updates are serialized into strictly increasing revisions', async (t) => {
  const { base, ws, clients } = await fixture(t);
  const subscriber = connect(ws, clients);
  await subscriber.opened;
  assert.deepEqual(await subscriber.next(), initial);

  const responses = await Promise.all(Array.from({ length: 8 }, (_, index) =>
    post(base, { selection: index % 2 ? 'star' : 'moon', source: 'device-a' })));
  const states = await Promise.all(responses.map(async (response) => {
    assert.equal(response.status, 200);
    return response.json();
  }));
  assert.deepEqual(states.map((state) => state.revision).sort((a, b) => a - b),
    [1, 2, 3, 4, 5, 6, 7, 8]);
  const observed = [];
  for (let index = 0; index < 8; index++) observed.push(await subscriber.next());
  assert.deepEqual(observed.map((state) => state.revision), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(await (await fetch(`${base}/api/state`)).json(), observed.at(-1));
});

test('allows the packaged Windows Tauri origin for HTTP and WebSocket', async (t) => {
  const { base, ws, clients } = await fixture(t);
  const tauriOrigin = 'http://tauri.localhost';
  const subscriber = connect(ws, clients, { origin: tauriOrigin });
  await subscriber.opened;
  assert.deepEqual(await subscriber.next(), initial);
  const response = await post(base, { selection: 'star', source: 'device-a' }, { origin: tauriOrigin });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), tauriOrigin);
  assert.deepEqual(await subscriber.next(), { selection: 'star', source: 'device-a', revision: 1 });
});