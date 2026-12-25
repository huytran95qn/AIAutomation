import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';

const MAX_BODY_BYTES = 8 * 1024;
const MAX_CLIENTS = 100;
const ALLOWED_ORIGINS = new Set([
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'http://127.0.0.1:1420',
  'http://localhost:1420',
  'http://127.0.0.1:4173',
  'http://localhost:4173',
  'http://tauri.localhost',
]);
const SELECTIONS = new Set(['sun', 'moon', 'star']);
const SOURCES = new Set(['device-a', 'device-b']);

function originAllowed(origin) {
  return origin === undefined || ALLOWED_ORIGINS.has(origin);
}

function sendJson(res, status, value) {
  if (res.writableEnded || res.destroyed) return;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

/** Create an independent, in-memory demo server. Call listen() to start it. */
export function createDemoServer({ host = '127.0.0.1', port = 4174 } = {}) {
  let state = { selection: 'sun', source: 'device-a', revision: 0 };
  let closing = false;
  let closePromise;
  const sockets = new Set();
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_BODY_BYTES });

  function broadcast() {
    const snapshot = JSON.stringify(state);
    for (const client of wss.clients) {
      if (client.readyState !== WebSocket.OPEN) continue;
      // Do not let a slow reader accumulate an unbounded outbound queue.
      if (client.bufferedAmount > MAX_BODY_BYTES) {
        client.terminate();
        continue;
      }
      client.send(snapshot, (error) => {
        if (error) client.terminate();
      });
    }
  }

  const server = http.createServer((req, res) => {
    req.on('error', () => {
      if (!res.destroyed) res.destroy();
    });
    res.setHeader('Vary', 'Origin');
    res.setHeader('Cache-Control', 'no-store');
    const origin = req.headers.origin;
    if (!originAllowed(origin)) {
      sendJson(res, 403, { error: 'Origin not allowed' });
      req.resume();
      return;
    }
    if (origin !== undefined) res.setHeader('Access-Control-Allow-Origin', origin);

    if (req.method === 'OPTIONS') {
      req.resume();
      if (req.url !== '/api/selection' && req.url !== '/api/state') {
        sendJson(res, 404, { error: 'Not found' });
        return;
      }
      const requestedMethod = req.headers['access-control-request-method'];
      const allowedMethod = req.url === '/api/selection' ? 'POST' : 'GET';
      const requestedHeaders = (req.headers['access-control-request-headers'] ?? '')
        .split(',').map((header) => header.trim().toLowerCase()).filter(Boolean);
      if ((requestedMethod && requestedMethod !== allowedMethod) ||
          requestedHeaders.some((header) => header !== 'content-type')) {
        sendJson(res, 403, { error: 'Preflight not allowed' });
        return;
      }
      res.writeHead(204, {
        'Access-Control-Allow-Methods': allowedMethod,
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }

    if (req.method === 'GET' && req.url === '/api/state') {
      req.resume();
      sendJson(res, 200, state);
      return;
    }

    if (req.method !== 'POST' || req.url !== '/api/selection') {
      sendJson(res, 404, { error: 'Not found' });
      req.resume();
      return;
    }

    if (!/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?\s*$/i.test(req.headers['content-type'] ?? '')) {
      sendJson(res, 415, { error: 'Content-Type must be application/json' });
      req.resume();
      return;
    }

    const contentLength = req.headers['content-length'];
    if (contentLength !== undefined && Number(contentLength) > MAX_BODY_BYTES) {
      res.setHeader('Connection', 'close');
      sendJson(res, 413, { error: 'Request body too large' });
      req.resume();
      return;
    }

    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (chunk) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        res.setHeader('Connection', 'close');
        sendJson(res, 413, { error: 'Request body too large' });
        req.resume();
      } else {
        chunks.push(chunk);
      }
    });
    req.on('end', () => {
      if (tooLarge || res.destroyed) return;
      let payload;
      try {
        // Fatal decoding prevents malformed UTF-8 from being silently replaced.
        payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
      } catch {
        sendJson(res, 400, { error: 'Invalid JSON' });
        return;
      }
      if (payload === null || typeof payload !== 'object' || Array.isArray(payload) ||
          !SELECTIONS.has(payload.selection) || !SOURCES.has(payload.source)) {
        sendJson(res, 400, { error: 'Invalid selection or source' });
        return;
      }
      if (state.revision === Number.MAX_SAFE_INTEGER) {
        sendJson(res, 503, { error: 'Revision limit reached' });
        return;
      }
      state = { selection: payload.selection, source: payload.source, revision: state.revision + 1 };
      broadcast();
      sendJson(res, 200, state);
    });
  });

  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  server.maxHeadersCount = 100;
  server.maxConnections = 200;
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    let status;
    if (closing) status = '503 Service Unavailable';
    else if (!originAllowed(req.headers.origin)) status = '403 Forbidden';
    else if (req.url !== '/ws') status = '404 Not Found';
    else if (wss.clients.size >= MAX_CLIENTS) status = '503 Service Unavailable';
    if (status) {
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      return;
    }
    wss.handleUpgrade(req, socket, head, (client) => wss.emit('connection', client, req));
  });
  wss.on('connection', (client) => {
    client.on('error', () => client.terminate());
    // This is a server-to-client channel; clients cannot mutate state via WS.
    client.on('message', () => client.close(1008, 'Messages are not accepted'));
    broadcast();
  });
  wss.on('error', () => {});

  return {
    server,
    listen() {
      if (closing) return Promise.reject(new Error('Server is closing'));
      return new Promise((resolve, reject) => {
        const onError = (error) => {
          server.off('listening', onListening);
          reject(error);
        };
        const onListening = () => {
          server.off('error', onError);
          resolve(server.address());
        };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(port, host);
      });
    },
    close() {
      if (closePromise) return closePromise;
      closing = true;
      closePromise = new Promise((resolve, reject) => {
        for (const client of wss.clients) client.close(1001, 'Server shutting down');
        const timer = setTimeout(() => {
          for (const client of wss.clients) client.terminate();
          for (const socket of sockets) socket.destroy();
        }, 1_000);
        timer.unref();
        wss.close();
        if (!server.listening) {
          clearTimeout(timer);
          for (const socket of sockets) socket.destroy();
          resolve();
          return;
        }
        server.close((error) => {
          clearTimeout(timer);
          if (error) reject(error);
          else resolve();
        });
        server.closeIdleConnections?.();
      });
      return closePromise;
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = process.env.PORT === undefined ? 4174 : Number(process.env.PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error('PORT must be an integer between 0 and 65535');
    process.exitCode = 1;
  } else {
    const demo = createDemoServer({ port });
    demo.listen().then((address) => {
      console.log(`Demo server listening on http://${address.address}:${address.port}`);
    }).catch((error) => {
      console.error('Failed to start demo server:', error.message);
      process.exitCode = 1;
    });
    for (const signal of ['SIGINT', 'SIGTERM']) {
      process.once(signal, () => {
        demo.close().catch((error) => {
          console.error('Failed to close demo server:', error.message);
          process.exitCode = 1;
        });
      });
    }
  }
}