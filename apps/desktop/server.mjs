import { createServer } from 'node:http';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';

const statePath = fileURLToPath(new URL('./.selection-state.json', import.meta.url));
const validUpdate = value => value && typeof value === 'object' &&
  ['sun', 'moon', 'star'].includes(value.selection) &&
  ['device-a', 'device-b'].includes(value.source);
let current = null;
try {
  const saved = JSON.parse(readFileSync(statePath, 'utf8'));
  if (!validUpdate(saved) || !Number.isSafeInteger(saved.revision) || saved.revision < 1) throw new Error('Invalid saved selection');
  current = { selection: saved.selection, source: saved.source, revision: saved.revision };
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

// Only local Vite pages may access this development service from a browser.
function allowedOrigin(origin) {
  if (!origin) return true;
  try {
    const url = new URL(origin);
    return url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) && ['1420', '4173'].includes(url.port);
  } catch {
    return false;
  }
}

const server = createServer((request, response) => {
  const origin = request.headers.origin;
  if (!allowedOrigin(origin)) {
    response.writeHead(403).end();
    return;
  }
  if (origin) response.setHeader('Access-Control-Allow-Origin', origin);
  response.setHeader('Vary', 'Origin');
  response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (request.url !== '/api/selection') {
    response.writeHead(404).end();
    return;
  }
  if (request.method === 'OPTIONS') {
    response.writeHead(204).end();
    return;
  }
  if (request.method !== 'POST') {
    response.writeHead(405, { Allow: 'POST, OPTIONS' }).end();
    return;
  }
  let body = '';
  let tooLarge = false;
  request.setEncoding('utf8');
  request.on('data', chunk => {
    if (tooLarge) return;
    body += chunk;
    if (body.length > 1024) { tooLarge = true; body = ''; }
  });
  request.on('error', () => { if (!response.headersSent) response.writeHead(400).end(); });
  request.on('end', () => {
    if (tooLarge) { response.writeHead(413).end(); return; }
    let value;
    try { value = JSON.parse(body); } catch { response.writeHead(400).end(); return; }
    if (!validUpdate(value)) { response.writeHead(400).end(); return; }
    const revision = (current?.revision ?? 0) + 1;
    if (!Number.isSafeInteger(revision)) { response.writeHead(500).end(); return; }
    const next = { selection: value.selection, source: value.source, revision };
    try {
      // Commit before broadcasting so a restart cannot move revisions backwards.
      writeFileSync(`${statePath}.tmp`, JSON.stringify(next));
      renameSync(`${statePath}.tmp`, statePath);
    } catch (error) {
      console.error('Could not persist selection:', error);
      response.writeHead(500).end();
      return;
    }
    current = next;
    const payload = JSON.stringify(next);
    for (const client of sockets.clients) {
      if (client.readyState === WebSocket.OPEN) client.send(payload, error => { if (error) console.error('WebSocket send failed:', error); });
    }
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(payload);
  });
});

const sockets = new WebSocketServer({ noServer: true });
sockets.on('connection', socket => {
  socket.on('error', error => console.error('WebSocket error:', error));
  if (current) socket.send(JSON.stringify(current), error => { if (error) console.error('WebSocket snapshot failed:', error); });
});
server.on('upgrade', (request, socket, head) => {
  socket.on('error', () => {});
  if (request.url !== '/ws' || !allowedOrigin(request.headers.origin)) {
    socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }
  sockets.handleUpgrade(request, socket, head, client => sockets.emit('connection', client, request));
});
server.listen(4174, '127.0.0.1', () => console.log('Selection server listening at http://127.0.0.1:4174'));