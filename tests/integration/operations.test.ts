import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { io, type Socket } from 'socket.io-client';
import { startKabboServer } from '../../server/src/index.js';
import { logOperation } from '../../server/src/adapters/logger.js';

const origin = 'https://kabbo.example';
const operator = 'example-operator-secret-for-the-test';
let root: string;
let server: Awaited<ReturnType<typeof startKabboServer>>;
let base: string;
const sockets: Socket[] = [];
const auth = { Authorization: 'Bearer ' + operator };

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'kabbo-ops-'));
  await mkdir(join(root, 'assets'));
  await writeFile(join(root, 'index.html'), '<title>Kabbo</title>');
  await writeFile(join(root, 'assets', 'app-test.js'), 'console.log("Kabbo")');
  await writeFile(join(root, 'salon-3.webp'), 'room');
  await writeFile(join(root, 'assets', 'app-test.js.map'), 'source map');
  await writeFile(join(root, '.env'), 'private');
  server = await startKabboServer(0, {
    allowedOrigins: [origin], staticDirectory: root, operatorToken: operator, bootstrapPerMinutePerIp: 2,
  });
  base = 'http://127.0.0.1:' + server.port;
});

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.disconnect();
  await server?.close();
  await rm(root, { recursive: true, force: true });
});

function post(body: object, headers: Record<string, string> = {}) {
  return fetch(base + '/api/rooms', {
    method: 'POST', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function connect(session: object, socketOrigin = origin) {
  const socket = io(base, {
    auth: session, transports: ['websocket'], reconnection: false,
    extraHeaders: { Origin: socketOrigin }, autoConnect: false,
  });
  sockets.push(socket);
  return new Promise<string>((resolve) => {
    socket.once('bind', () => resolve('bound'));
    socket.once('connect_error', (error) => resolve(error.message));
    socket.connect();
  });
}

it('serves the build, isolates metrics and keeps source and fixture routes unavailable', async () => {
  const health = await fetch(base + '/health');
  expect(await health.json()).toEqual({ ok: true });
  expect(health.headers.get('referrer-policy')).toBe('no-referrer');
  expect(health.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  expect(await (await fetch(base)).text()).toBe('<title>Kabbo</title>');
  const asset = await fetch(base + '/assets/app-test.js', { method: 'HEAD' });
  expect(asset.status).toBe(200);
  expect(asset.headers.get('content-type')).toContain('javascript');
  expect(await asset.text()).toBe('');
  for (const path of ['/.env', '/assets/app-test.js.map', '/server/src/cli.ts',
    '/tests/e2e/test-server.ts', '/fixture', '/assets/%2e%2e%2f.env',
    '/ops/metrics/']) {
    expect((await fetch(base + path)).status, path).toBe(404);
  }
  const bundledClient = await fetch(base + '/socket.io/socket.io.js');
  expect(bundledClient.ok).toBe(false);
  expect(bundledClient.headers.get('content-type')).not.toContain('javascript');
  expect((await fetch(base + '/ops/metrics')).status).toBe(403);
  expect((await fetch(base + '/ops/metrics', { headers: { Authorization: 'Bearer incorrect' } })).status).toBe(403);
  const metrics = await (await fetch(base + '/ops/metrics', { headers: auth })).json();
  expect(metrics).toMatchObject({
    loadMode: false, rooms: 0, timers: 0, queuedActions: 0, connections: 0, sessions: 0,
    cpu: { user: expect.any(Number) }, memory: { rss: expect.any(Number), heapUsed: expect.any(Number) },
    maxRssBytes: expect.any(Number),
    loopP99Ms: expect.any(Number),
  });
});

it('enforces origin, payload size, rate limits and session ownership', async () => {
  expect((await post({ nickname: 'Alice' }, { Origin: 'https://other.example' })).status).toBe(403);
  expect((await post({ nickname: 'x'.repeat(4096) })).status).toBe(413);
  const response = await post({ nickname: 'Alice' }, { Origin: origin });
  expect(response.status).toBe(201);
  const session = await response.json();
  expect((await post({ nickname: 'Another' }, { 'X-Real-IP': '192.0.2.1' })).status).toBe(429);
  expect(await connect({ ...session, sessionToken: '0'.repeat(64) })).toBe('UNAUTHORIZED');
  expect(await connect(session, 'https://other.example')).not.toBe('bound');
  expect(await connect(session)).toBe('bound');
});

it('drains live connections and invalidates the previous sessions at restart', async () => {
  const session = await (await post({ nickname: 'Alice' })).json();
  expect(await connect(session)).toBe('bound');
  const socket = sockets.at(-1)!;
  const action = { requestId: crypto.randomUUID(), matchId: 0, actionSeq: 1,
    action: { type: 'SET_READY', ready: true } };
  await socket.timeout(2000).emitWithAck('action', action);
  await socket.timeout(2000).emitWithAck('action', action);
  await socket.timeout(2000).emitWithAck('action', {});
  const metrics = await (await fetch(base + '/ops/metrics', { headers: auth })).json();
  expect(metrics.actions).toEqual({
    accepted: 1, duplicates: 1, penalties: 0, rejectedByReason: { INVALID_PAYLOAD: 1 },
  });
  expect(metrics).toMatchObject({ rooms: 1, connections: 1, sessions: 1 });
  for (const privateValue of Object.values(session)) {
    expect(JSON.stringify(metrics)).not.toContain(privateValue);
  }
  const closed = new Promise<void>(resolve => sockets.at(-1)!.once('disconnect', () => resolve()));
  const port = server.port;
  await Promise.all([server.close(), server.close(), closed]);
  expect(server.roomManager.operationalCounts()).toEqual({
    rooms: 0, timers: 0, sessions: 0, queuedActions: 0, queuedTasks: 0,
  });
  server = await startKabboServer(port, { allowedOrigins: [origin] });
  expect(await connect(session)).toBe('UNAUTHORIZED');
  const join = await fetch(base + '/api/rooms/' + session.roomCode + '/join', {
    method: 'POST', body: JSON.stringify({ nickname: 'Another' }),
  });
  expect(join.status).toBe(404);
  expect(await join.json()).toEqual({ error: 'ROOM_NOT_FOUND' });
  expect((await fetch(base + '/ops/metrics', { headers: auth })).status).toBe(404);
});

it('emits only timestamp and event fields in operational logs', () => {
  for (const event of ['listening', 'stopped', 'request_failed', 'room_corrupted'] as const) {
    logOperation(event, line => {
      expect(JSON.parse(line)).toEqual({ time: expect.any(String), event });
    });
  }
});

it('serves the same bundle over Brotli, gzip and identity, with matching HEAD lengths', async () => {
  const url = base + '/assets/app-test.js';
  for (const [accept, encoding] of [['gzip, br', 'br'], ['br;q=0, gzip', 'gzip'], ['identity', null]] as const) {
    const headers = { 'Accept-Encoding': accept };
    const response = await fetch(url, { headers });
    expect(response.headers.get('content-encoding')).toBe(encoding);
    expect(response.headers.get('vary')).toBe('Accept-Encoding');
    expect(response.headers.get('cache-control')).toContain('immutable');
    expect(await response.text()).toBe('console.log("Kabbo")');
    const head = await fetch(url, { headers, method: 'HEAD' });
    expect(head.headers.get('content-length')).toBe(response.headers.get('content-length'));
    expect(head.headers.get('content-encoding')).toBe(encoding);
  }
  expect((await fetch(base)).headers.get('cache-control')).toBe('no-cache');
  const art = await fetch(base + '/salon-3.webp');
  expect(art.headers.get('cache-control')).toBe('private, max-age=300');
  expect(art.headers.get('content-encoding')).toBeNull();
});
