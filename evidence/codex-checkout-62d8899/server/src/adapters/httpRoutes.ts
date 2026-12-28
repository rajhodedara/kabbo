import type { IncomingMessage, ServerResponse } from 'node:http';
import { LIMITS } from '@kabbo/shared';
import type { RoomManager } from '../application/roomManager.js';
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
  });
  res.end(payload);
}

async function readJsonBody(
  req: IncomingMessage,
): Promise<{ ok: true; data: unknown } | { ok: false; status: number; error: string }> {
  const chunks: Buffer[] = [];
  let total = 0;

  try {
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > LIMITS.maxPayloadBytes) {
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
  options: { allowedOrigins?: string[]; now?: () => number; bootstrapPerMinutePerIp?: number } = {},
) {
  const bootstrapLimiter = new SlidingWindowLimiter(
    options.bootstrapPerMinutePerIp ?? LIMITS.bootstrapPerMinutePerIp,
    60_000,
  );
  const now = options.now ?? (() => Date.now());

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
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

      const ip = req.socket.remoteAddress ?? 'unknown';

      if (method === 'POST' && url === '/api/rooms') {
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
        const session = await roomManager.createRoom(parsed.data.nickname);
        sendJson(res, 201, {
          roomCode: session.roomCode,
          playerId: session.playerId,
          sessionToken: session.token,
        });
        return;
      }

      const joinMatch = /^\/api\/rooms\/([A-Za-z0-9]{6})\/join$/.exec(url);
      if (method === 'POST' && joinMatch) {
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

      sendJson(res, 404, { error: 'NOT_FOUND' });
    } catch {
      sendJson(res, 500, { error: 'INTERNAL_ERROR' });
    }
  };
}
