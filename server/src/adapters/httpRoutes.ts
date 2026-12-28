import type { IncomingMessage, ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { LIMITS } from '@kabbo/shared';
import type { RoomManager } from '../application/roomManager.js';
import type { createStaticHandler } from './staticFiles.js';
import {
  createRoomBodySchema,
  isOriginAllowed,
  joinRoomBodySchema,
  SlidingWindowLimiter,
} from './validation.js';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  if (res.writableEnded || res.destroyed) return;
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...(status === 413 ? { Connection: 'close' } : {}),
  });
  res.end(payload);
}

async function readJsonBody(
  req: IncomingMessage,
): Promise<{ ok: true; data: unknown } | { ok: false; status: number; error: string }> {
  const chunks: Buffer[] = [];
  let total = 0;

  try {
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > LIMITS.maxPayloadBytes) {
        req.resume();
        return { ok: false, status: 413, error: 'PAYLOAD_TOO_LARGE' };
      }
      chunks.push(buf);
    }
  } catch {
    return { ok: false, status: 400, error: 'REQUEST_ABORTED' };
  }

  try {
    const text = Buffer.concat(chunks).toString('utf8');
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, status: 400, error: 'INVALID_JSON' };
  }
}

export function createHttpHandler(
  roomManager: RoomManager,
  options: {
    allowedOrigins?: string[];
    now?: () => number;
    bootstrapPerMinutePerIp?: number;
    staticFiles?: Awaited<ReturnType<typeof createStaticHandler>>;
    operatorToken?: string;
    operatorSnapshot?: () => object;
    trustedProxyIp?: string;
    draining?: () => boolean;
    onError?: () => void;
  } = {},
) {
  const bootstrapLimiter = new SlidingWindowLimiter(
    options.bootstrapPerMinutePerIp ?? LIMITS.bootstrapPerMinutePerIp,
    60_000,
  );
  const now = options.now ?? (() => Date.now());
  const operatorToken = options.operatorToken ? Buffer.from(options.operatorToken) : null;

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', "base-uri 'none'; object-src 'none'; frame-ancestors 'none'");
    try {
      const origin = req.headers.origin;
      if (!isOriginAllowed(origin, req.headers.host, options.allowedOrigins)) {
        sendJson(res, 403, { error: 'FORBIDDEN_ORIGIN' });
        return;
      }

      const url = (req.url ?? '/').split('?')[0] ?? '/';
      const method = req.method ?? 'GET';

      if (method === 'GET' && url === '/health') {
        sendJson(res, 200, { ok: true });
        return;
      }

      if (method === 'GET' && url === '/ready') {
        if (options.draining?.()) {
          sendJson(res, 503, { ok: false, ready: false, error: 'SHUTTING_DOWN' });
        } else {
          sendJson(res, 200, { ok: true, ready: true });
        }
        return;
      }

      if (method === 'GET' && url === '/ops/metrics' && operatorToken) {
        const auth = req.headers.authorization ?? '';
        const presented = Buffer.from(auth.startsWith('Bearer ') ? auth.slice(7) : '');
        if (presented.length !== operatorToken.length || !timingSafeEqual(presented, operatorToken)) {
          sendJson(res, 403, { error: 'FORBIDDEN' });
          return;
        }
        sendJson(res, 200, options.operatorSnapshot?.());
        return;
      }

      const isDraining = options.draining?.() === true;
      const peer = req.socket.remoteAddress ?? 'unknown';
      const forwarded = req.headers['x-real-ip'];
      const ip = peer === options.trustedProxyIp && typeof forwarded === 'string' && isIP(forwarded)
        ? forwarded : peer;

      if (method === 'POST' && url === '/api/rooms') {
        if (isDraining) {
          sendJson(res, 503, { error: 'SHUTTING_DOWN' });
          return;
        }
        if (!bootstrapLimiter.allow(ip, now())) {
          sendJson(res, 429, { error: 'RATE_LIMITED' });
          return;
        }
        const raw = await readJsonBody(req);
        if (!raw.ok) {
          sendJson(res, raw.status, { error: raw.error });
          return;
        }
        const parsed = createRoomBodySchema.safeParse(raw.data);
        if (!parsed.success) {
          sendJson(res, 400, { error: 'INVALID_PAYLOAD' });
          return;
        }
        try {
          const session = await roomManager.createRoom(parsed.data.nickname);
          sendJson(res, 201, {
            roomCode: session.roomCode,
            playerId: session.playerId,
            sessionToken: session.token,
          });
        } catch (err) {
          if (err instanceof Error && err.message === 'SERVER_STOPPING') {
            sendJson(res, 503, { error: 'SHUTTING_DOWN' });
            return;
          }
          throw err;
        }
        return;
      }

      const joinMatch = /^\/api\/rooms\/([A-Za-z0-9]{6})\/join$/.exec(url);
      if (method === 'POST' && joinMatch) {
        if (isDraining) {
          sendJson(res, 503, { error: 'SHUTTING_DOWN' });
          return;
        }
        if (!bootstrapLimiter.allow(ip, now())) {
          sendJson(res, 429, { error: 'RATE_LIMITED' });
          return;
        }
        const raw = await readJsonBody(req);
        if (!raw.ok) {
          sendJson(res, raw.status, { error: raw.error });
          return;
        }
        const parsed = joinRoomBodySchema.safeParse(raw.data);
        if (!parsed.success) {
          sendJson(res, 400, { error: 'INVALID_PAYLOAD' });
          return;
        }
        const result = await roomManager.joinRoom(joinMatch[1]!, parsed.data.nickname);
        if (!result.ok) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 200, {
          roomCode: result.session.roomCode,
          playerId: result.session.playerId,
          sessionToken: result.session.token,
        });
        return;
      }

      if (await options.staticFiles?.(url, method, res)) return;
      sendJson(res, 404, { error: 'NOT_FOUND' });
    } catch {
      options.onError?.();
      if (res.headersSent) res.destroy();
      else sendJson(res, 500, { error: 'INTERNAL_ERROR' });
    }
  };
}
