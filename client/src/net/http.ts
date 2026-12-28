import type { RoomSession } from './session';

export const DEFAULT_HTTP_TIMEOUT_MS = 10_000;

const ROOM_CODE_PATTERN = /^[A-Za-z0-9]{6}$/;

const SERVER_ERROR_MESSAGES: Record<string, string> = {
  ROOM_NOT_FOUND: 'Room not found. Check the code and try again.',
  ROOM_FULL: 'This room is full.',
  MATCH_ALREADY_STARTED: 'This match has already started.',
  RATE_LIMITED: 'Too many requests. Please wait a moment and try again.',
  SHUTTING_DOWN: 'Server is restarting. Please try again shortly.',
  INVALID_PAYLOAD: 'Please check your nickname and room code.',
  INVALID_JSON: 'Could not process request. Please try again.',
  PAYLOAD_TOO_LARGE: 'Request was too large. Please shorten your nickname.',
  FORBIDDEN_ORIGIN: 'Request origin is not allowed.',
  REQUEST_ABORTED: 'Request was interrupted. Please try again.',
  INTERNAL_ERROR: 'Server error. Please try again.',
};

export type RoomHttpFailureKind = 'aborted' | 'timeout' | 'network' | 'malformed' | 'http';

export type RoomHttpResult =
  | { ok: true; session: RoomSession }
  | { ok: false; kind: 'aborted' }
  | {
      ok: false;
      kind: Exclude<RoomHttpFailureKind, 'aborted'>;
      status?: number;
      code?: string;
      message: string;
    };

export interface RoomHttpOptions {
  fetchFn?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
  setTimeoutFn?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: (id: ReturnType<typeof setTimeout>) => void;
}

export function parseRoomSession(value: unknown): RoomSession | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const { roomCode, playerId, sessionToken } = record;
  if (
    typeof roomCode !== 'string' ||
    !ROOM_CODE_PATTERN.test(roomCode.trim()) ||
    typeof playerId !== 'string' ||
    playerId.trim().length === 0 ||
    typeof sessionToken !== 'string' ||
    sessionToken.trim().length === 0
  ) {
    return null;
  }
  return {
    roomCode: roomCode.trim().toUpperCase(),
    playerId: playerId.trim(),
    sessionToken: sessionToken.trim(),
  };
}

export function mapServerErrorCode(code: string | undefined, fallbackMessage: string): string {
  if (code && Object.prototype.hasOwnProperty.call(SERVER_ERROR_MESSAGES, code)) {
    return SERVER_ERROR_MESSAGES[code]!;
  }
  return fallbackMessage;
}

async function readErrorCode(res: Response): Promise<string | undefined> {
  try {
    const body = (await res.json()) as unknown;
    if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
      const code = (body as Record<string, unknown>).error;
      if (typeof code === 'string' && code.length > 0) {
        return code;
      }
    }
  } catch {
    // Non-JSON error body; fall back to generic message.
  }
  return undefined;
}

async function postRoomSession(
  url: string,
  payload: unknown,
  fallbackMessage: string,
  options: RoomHttpOptions = {},
): Promise<RoomHttpResult> {
  const fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
  const timeoutMs = options.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS;
  const setTimeoutFn = options.setTimeoutFn ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimeoutFn = options.clearTimeoutFn ?? ((id) => clearTimeout(id));
  const externalSignal = options.signal;

  if (externalSignal?.aborted) {
    return { ok: false, kind: 'aborted' };
  }

  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort();
  };
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  const timer = setTimeoutFn(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const res = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (externalSignal?.aborted) {
      return { ok: false, kind: 'aborted' };
    }
    if (timedOut) {
      return {
        ok: false,
        kind: 'timeout',
        message: 'Request timed out. Please try again.',
      };
    }

    if (!res.ok) {
      const code = await readErrorCode(res);
      if (externalSignal?.aborted) {
        return { ok: false, kind: 'aborted' };
      }
      if (timedOut) {
        return {
          ok: false,
          kind: 'timeout',
          message: 'Request timed out. Please try again.',
        };
      }
      return {
        ok: false,
        kind: 'http',
        status: res.status,
        ...(code ? { code } : {}),
        message: mapServerErrorCode(code, fallbackMessage),
      };
    }

    let body: unknown;
    try {
      body = await res.json();
    } catch {
      return {
        ok: false,
        kind: 'malformed',
        message: 'Invalid response from server. Please try again.',
      };
    }

    const session = parseRoomSession(body);
    if (!session) {
      return {
        ok: false,
        kind: 'malformed',
        message: 'Invalid response from server. Please try again.',
      };
    }

    return { ok: true, session };
  } catch {
    if (externalSignal?.aborted) {
      return { ok: false, kind: 'aborted' };
    }
    if (timedOut) {
      return {
        ok: false,
        kind: 'timeout',
        message: 'Request timed out. Please try again.',
      };
    }
    return {
      ok: false,
      kind: 'network',
      message: 'Could not reach the server. Check your connection and try again.',
    };
  } finally {
    clearTimeoutFn(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

export function createRoomHttp(
  nickname: string,
  options: RoomHttpOptions = {},
): Promise<RoomHttpResult> {
  return postRoomSession('/api/rooms', { nickname }, 'Failed to create room', options);
}

export function joinRoomHttp(
  roomCode: string,
  nickname: string,
  options: RoomHttpOptions = {},
): Promise<RoomHttpResult> {
  const normalized = roomCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
  if (!ROOM_CODE_PATTERN.test(normalized)) {
    return Promise.resolve({
      ok: false,
      kind: 'http',
      code: 'INVALID_PAYLOAD',
      message: mapServerErrorCode('INVALID_PAYLOAD', 'Failed to join room'),
    });
  }
  return postRoomSession(
    `/api/rooms/${normalized}/join`,
    { nickname },
    'Failed to join room',
    options,
  );
}
