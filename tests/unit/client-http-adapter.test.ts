import { describe, expect, it, vi } from 'vitest';
import type { RoomSession, SessionConnection } from '../../client/src/net/session.js';
import {
  createRoomHttp,
  joinRoomHttp,
  parseRoomSession,
} from '../../client/src/net/http.js';
import { SessionOwnershipController } from '../../client/src/state/sessionOwner.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeFakeConnection(): SessionConnection {
  return {
    isConnected: () => false,
    getBindingGeneration: () => 0,
    connect: () => {},
    sendAction: async () => null,
    syncClock: async () => null,
    resync: async () => null,
    disconnect: () => {},
  };
}

describe('parseRoomSession', () => {
  it('accepts valid session payloads and normalizes roomCode', () => {
    expect(
      parseRoomSession({
        roomCode: 'ab12cd',
        playerId: 'p1',
        sessionToken: 'tok123',
        extraIgnored: true,
      }),
    ).toEqual({
      roomCode: 'AB12CD',
      playerId: 'p1',
      sessionToken: 'tok123',
    });
  });

  it('rejects null, arrays, missing fields, empty strings, and invalid room codes', () => {
    expect(parseRoomSession(null)).toBeNull();
    expect(parseRoomSession([])).toBeNull();
    expect(parseRoomSession({ roomCode: 'AB12', playerId: 'p1', sessionToken: 't' })).toBeNull();
    expect(parseRoomSession({ roomCode: 'AB12CD', playerId: '', sessionToken: 't' })).toBeNull();
    expect(parseRoomSession({ roomCode: 'AB12CD', playerId: 'p1', sessionToken: '   ' })).toBeNull();
    expect(parseRoomSession({ roomCode: 'AB12CD', playerId: 'p1' })).toBeNull();
  });
});

describe('room HTTP adapter', () => {
  it('maps actual server error codes and falls back safely for unknown or non-JSON bodies', async () => {
    const cases: Array<[number, unknown, string]> = [
      [404, { error: 'ROOM_NOT_FOUND' }, 'Room not found. Check the code and try again.'],
      [409, { error: 'ROOM_FULL' }, 'This room is full.'],
      [409, { error: 'MATCH_ALREADY_STARTED' }, 'This match has already started.'],
      [429, { error: 'RATE_LIMITED' }, 'Too many requests. Please wait a moment and try again.'],
      [503, { error: 'SHUTTING_DOWN' }, 'Server is restarting. Please try again shortly.'],
      [500, { error: 'UNEXPECTED_STACK_TRACE' }, 'Failed to join room'],
    ];

    for (const [status, body, expectedMessage] of cases) {
      const fetchFn = vi.fn<typeof fetch>(async () => jsonResponse(body, status));
      const res = await joinRoomHttp('AB12CD', 'Alice', { fetchFn });
      expect(res.ok).toBe(false);
      if (!res.ok && res.kind !== 'aborted') {
        expect(res.kind).toBe('http');
        expect(res.message).toBe(expectedMessage);
      }
      expect(fetchFn).toHaveBeenCalledTimes(1);
    }

    const htmlFetch = vi.fn<typeof fetch>(
      async () => new Response('<html>502 Bad Gateway</html>', { status: 502 }),
    );
    const htmlRes = await createRoomHttp('Alice', { fetchFn: htmlFetch });
    expect(htmlRes).toEqual({
      ok: false,
      kind: 'http',
      status: 502,
      message: 'Failed to create room',
    });
  });

  it('returns network error on offline rejection without throwing or duplicating POST', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => {
      throw new TypeError('Failed to fetch');
    });
    const res = await createRoomHttp('Alice', { fetchFn });
    expect(res).toEqual({
      ok: false,
      kind: 'network',
      message: 'Could not reach the server. Check your connection and try again.',
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('rejects malformed success JSON and partial session objects', async () => {
    const badJsonFetch = vi.fn<typeof fetch>(
      async () => new Response('{not-json', { status: 201 }),
    );
    const badJsonRes = await createRoomHttp('Alice', { fetchFn: badJsonFetch });
    expect(badJsonRes).toEqual({
      ok: false,
      kind: 'malformed',
      message: 'Invalid response from server. Please try again.',
    });

    const partialFetch = vi.fn<typeof fetch>(
      async () => jsonResponse({ roomCode: 'AB12CD', playerId: 'p1' }, 201),
    );
    const partialRes = await createRoomHttp('Alice', { fetchFn: partialFetch });
    expect(partialRes).toEqual({
      ok: false,
      kind: 'malformed',
      message: 'Invalid response from server. Please try again.',
    });
  });

  it('distinguishes internal timeout from external abort (supersession)', async () => {
    vi.useFakeTimers();
    try {
      const hangingFetch: typeof fetch = (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });

      const timeoutPromise = createRoomHttp('Alice', { fetchFn: hangingFetch, timeoutMs: 1000 });
      await vi.advanceTimersByTimeAsync(1000);
      await expect(timeoutPromise).resolves.toEqual({
        ok: false,
        kind: 'timeout',
        message: 'Request timed out. Please try again.',
      });

      const controller = new AbortController();
      const abortPromise = createRoomHttp('Alice', {
        fetchFn: hangingFetch,
        signal: controller.signal,
        timeoutMs: 5000,
      });
      controller.abort();
      await expect(abortPromise).resolves.toEqual({ ok: false, kind: 'aborted' });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('SessionOwnershipController HTTP failure recovery', () => {
  it('clears busy state without persisting malformed sessions and allows intentional retry', async () => {
    const saved: RoomSession[] = [];
    let attempt = 0;
    const fetchFn = vi.fn<typeof fetch>(async () => {
      attempt++;
      if (attempt === 1) {
        return jsonResponse({ roomCode: 'AB12CD', playerId: 'p1' }, 201); // missing sessionToken
      }
      if (attempt === 2) {
        throw new TypeError('Offline');
      }
      return jsonResponse({ roomCode: 'AB12CD', playerId: 'p1', sessionToken: 'tok-ok' }, 201);
    });

    const owner = new SessionOwnershipController({
      storage: {
        save: (s) => saved.push(s),
        loadActive: () => null,
        clear: () => {},
      },
      createConnection: makeFakeConnection,
      fetchFn,
    });

    // Attempt 1: malformed success body.
    await owner.createRoom('Alice');
    expect(owner.getSnapshot().busy).toBe(false);
    expect(owner.getSnapshot().phase).toBe('idle');
    expect(owner.getSnapshot().error).toBe('Invalid response from server. Please try again.');
    expect(saved).toEqual([]);
    expect(fetchFn).toHaveBeenCalledTimes(1);

    // Attempt 2: offline rejection.
    await owner.createRoom('Alice');
    expect(owner.getSnapshot().busy).toBe(false);
    expect(owner.getSnapshot().phase).toBe('idle');
    expect(owner.getSnapshot().error).toBe(
      'Could not reach the server. Check your connection and try again.',
    );
    expect(saved).toEqual([]);
    expect(fetchFn).toHaveBeenCalledTimes(2);

    // Attempt 3: intentional retry succeeds and persists validated session.
    await owner.createRoom('Alice');
    expect(saved).toEqual([{ roomCode: 'AB12CD', playerId: 'p1', sessionToken: 'tok-ok' }]);
    expect(owner.getSnapshot().phase).toBe('binding');
    expect(owner.getSnapshot().busy).toBe(true);
    expect(owner.getSnapshot().error).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(3);

    owner.dispose();
  });
});
