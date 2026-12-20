import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionAck, ActionEnvelope, ProjectedGameState } from '@kabbo/shared';
import { KabboClientConnection } from '../../client/src/net/session.js';

type Reply = (err: Error | null, ack?: ActionAck) => void;

const transport = vi.hoisted(() => ({
  on: vi.fn(),
  emit: vi.fn(),
  timeout: vi.fn(),
  disconnect: vi.fn(),
}));
vi.mock('socket.io-client', () => ({ io: () => transport }));

describe('client acknowledgment lifetime', () => {
  let conn: KabboClientConnection;

  function receive(event: string, payload?: unknown) {
    const registration = transport.on.mock.calls.find(([name]) => name === event);
    expect(registration).toBeDefined();
    registration![1](payload);
  }

  function bind(matchId: number) {
    receive('bind', { nextActionSeq: 1, state: { matchId } as ProjectedGameState });
  }

  function lastRequest() {
    const [, env, reply] = transport.emit.mock.lastCall as [string, ActionEnvelope, Reply];
    const ack: ActionAck = {
      requestId: env.requestId,
      matchId: env.matchId,
      accepted: true,
      reason: 'OK',
      stateRevision: 1,
    };
    return { ack, reply };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    transport.timeout.mockReturnValue(transport);
    conn = new KabboClientConnection();
    conn.connect({ roomCode: 'ABCDEF', playerId: 'p1', sessionToken: 'token' }, {
      onState: () => {},
      onKicked: () => {},
    });
    receive('connect');
  });

  it('drops actions before bind and discards a response after the match changes', async () => {
    await expect(conn.sendAction(1, { type: 'DRAW' }, 1)).resolves.toBeNull();
    expect(transport.emit).not.toHaveBeenCalled();

    bind(1);
    const pending = conn.sendAction(1, { type: 'DRAW' }, 1);
    const { ack, reply } = lastRequest();
    receive('state', { state: { matchId: 2 } });
    reply(null, ack);
    await expect(pending).resolves.toBeNull();
  });

  it('ignores an old acknowledgment after reconnecting to the same match', async () => {
    bind(1);
    const pending = conn.sendAction(1, { type: 'DRAW' }, 1);
    const { ack, reply } = lastRequest();
    receive('disconnect');
    receive('connect');
    bind(1);
    reply(null, ack);
    await expect(pending).resolves.toBeNull();
  });

  it('accepts a successful start acknowledgment for the newly published match', async () => {
    bind(1);
    const pending = conn.sendAction(1, { type: 'START_MATCH' });
    const { ack, reply } = lastRequest();
    receive('state', { state: { matchId: 2 } });
    reply(null, { ...ack, matchId: 2 });
    await expect(pending).resolves.toMatchObject({ accepted: true, matchId: 2 });
  });
});
