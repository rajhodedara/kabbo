import { io as ioClient, Socket as IOSocket } from 'socket.io-client';
import { Client as ColyseusClient, Room as ColyseusRoom } from '@colyseus/sdk';

export interface UnifiedStateSnapshot {
  roomId: string;
  phase: string;
  hostPlayerId: string;
  drawPileCount: number;
  currentTurnPlayerId: string | null;
  turnActionCompleted: boolean;
  burstAvailable: boolean;
  activeDiscardId: number | null;
  topDiscardCard: { id: number; suit: string; rank: number } | null;
  myPendingDraw: { id: number; suit: string; rank: number } | null;
  pendingTransfer: {
    fromPlayerId: string;
    toPlayerId: string;
    targetSlotIndex: number;
  } | null;
  players: {
    id: string;
    slots: { slotIndex: number; occupied: boolean; card?: { id: number; suit: string; rank: number } }[];
    ready: boolean;
    connected: boolean;
    abandoned: boolean;
  }[];
  scores: Record<string, number> | null;
  winnerIds: string[];
}

export interface UnifiedClient {
  playerId: string;
  latestState: UnifiedStateSnapshot | null;
  inspectResults: Array<{ source: string; targetPlayerId: string; slotIndex: number; card: { id: number; suit: string; rank: number } }>;
  publicEvents: Array<{ type: string; payload: Record<string, unknown> }>;
  rawPayloads: unknown[];
  kickedReason: string | null;
  sendAction(action: Record<string, unknown>, requestId?: string): Promise<{ accepted: boolean; duplicate?: boolean; reason?: string }>;
  disconnect(): Promise<void>;
  waitForState(predicate: (s: UnifiedStateSnapshot) => boolean, timeoutMs?: number): Promise<UnifiedStateSnapshot>;
}

export async function createRoomViaHttp(
  baseUrl: string,
  players: { id: string; name: string }[],
  seed: number,
  config: Record<string, unknown> = {}
): Promise<{ roomId: string; players: { id: string; name: string; token: string }[] }> {
  const res = await fetch(`${baseUrl}/rooms`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ players, seed, config }),
  });
  if (!res.ok) throw new Error(`HTTP /rooms failed: ${res.status}`);
  return (await res.json()) as { roomId: string; players: { id: string; name: string; token: string }[] };
}

export async function connectSocketIOClient(
  baseUrl: string,
  roomId: string,
  playerId: string,
  token: string
): Promise<UnifiedClient> {
  const socket: IOSocket = ioClient(baseUrl, {
    transports: ['websocket'],
    auth: { roomId, playerId, token },
    reconnection: false,
    forceNew: true,
  });

  const client: UnifiedClient = {
    playerId,
    latestState: null,
    inspectResults: [],
    publicEvents: [],
    rawPayloads: [],
    kickedReason: null,
    sendAction(action, requestId) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Socket.IO action ack timeout')), 5000);
        socket.emit('action', { requestId, action }, (ack: { accepted: boolean; duplicate?: boolean; reason?: string }) => {
          clearTimeout(timer);
          resolve(ack);
        });
      });
    },
    async disconnect() {
      socket.disconnect();
    },
    waitForState(predicate, timeoutMs = 4000) {
      if (client.latestState && predicate(client.latestState)) {
        return Promise.resolve(client.latestState);
      }
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          socket.off('state', handler);
          reject(new Error(`waitForState timeout for ${playerId}`));
        }, timeoutMs);
        const handler = (st: UnifiedStateSnapshot) => {
          if (predicate(st)) {
            clearTimeout(timer);
            socket.off('state', handler);
            resolve(st);
          }
        };
        socket.on('state', handler);
      });
    },
  };

  socket.on('state', (st: UnifiedStateSnapshot) => {
    client.rawPayloads.push({ event: 'state', data: st });
    client.latestState = {
      ...st,
      topDiscardCard: (st as unknown as { topDiscard?: { card: { id: number; suit: string; rank: number } } | null }).topDiscard?.card ?? null,
    };
  });
  socket.on('inspect_result', (ev) => {
    client.rawPayloads.push({ event: 'inspect_result', data: ev });
    client.inspectResults.push(ev);
  });
  socket.on('public_event', (ev) => {
    client.rawPayloads.push({ event: 'public_event', data: ev });
    client.publicEvents.push(ev);
  });
  socket.on('kicked', (d: { reason: string }) => {
    client.kickedReason = d.reason;
  });

  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Socket.IO connect timeout')), 5000);
    socket.once('connect', () => {
      if (client.latestState) {
        clearTimeout(t);
        resolve();
      } else {
        socket.once('state', () => {
          clearTimeout(t);
          resolve();
        });
      }
    });
    socket.once('connect_error', (err) => {
      clearTimeout(t);
      reject(err);
    });
  });

  return client;
}

export async function connectColyseusClient(
  wsUrl: string,
  roomId: string,
  playerId: string,
  token: string
): Promise<UnifiedClient> {
  const sdk = new ColyseusClient(wsUrl);
  const room: ColyseusRoom = await sdk.joinOrCreate('kabbo', { kabboRoomId: roomId, playerId, token });

  const toSnapshot = (st: Record<string, unknown>): UnifiedStateSnapshot => {
    const playersMap = st.players as Map<string, Record<string, unknown>> | undefined;
    const players: UnifiedStateSnapshot['players'] = [];
    if (playersMap) {
      playersMap.forEach((p, id) => {
        const slotsArr = (p.slots as Array<Record<string, unknown>> | undefined) ?? [];
        players.push({
          id,
          ready: Boolean(p.ready),
          connected: Boolean(p.connected),
          abandoned: Boolean(p.abandoned),
          slots: slotsArr.map((s) => ({
            slotIndex: Number(s.slotIndex),
            occupied: Boolean(s.occupied),
            ...(s.hasRevealedCard && s.revealedCard
              ? {
                  card: {
                    id: Number((s.revealedCard as Record<string, unknown>).id),
                    suit: String((s.revealedCard as Record<string, unknown>).suit),
                    rank: Number((s.revealedCard as Record<string, unknown>).rank),
                  },
                }
              : {}),
          })),
        });
      });
      players.sort((a, b) => a.id.localeCompare(b.id));
    }

    const myPlayer = playersMap?.get(playerId);
    const hasPendingDraw = Boolean(myPlayer?.hasPendingDraw);
    const pendingDrawRaw = myPlayer?.pendingDrawCard as Record<string, unknown> | undefined;
    const myPendingDraw =
      hasPendingDraw && pendingDrawRaw && Number(pendingDrawRaw.id) >= 0
        ? { id: Number(pendingDrawRaw.id), suit: String(pendingDrawRaw.suit), rank: Number(pendingDrawRaw.rank) }
        : null;

    const topDiscardRaw = st.topDiscardCard as Record<string, unknown> | undefined;
    const topDiscardCard =
      st.hasTopDiscard && topDiscardRaw && Number(topDiscardRaw.id) >= 0
        ? { id: Number(topDiscardRaw.id), suit: String(topDiscardRaw.suit), rank: Number(topDiscardRaw.rank) }
        : null;

    const scoresMap = st.scores as Map<string, number> | undefined;
    let scores: Record<string, number> | null = null;
    if (scoresMap && scoresMap.size > 0) {
      scores = {};
      scoresMap.forEach((v, k) => {
        scores![k] = v;
      });
    }

    return {
      roomId: String(st.roomId ?? ''),
      phase: String(st.phase ?? ''),
      hostPlayerId: String(st.hostPlayerId ?? ''),
      drawPileCount: Number(st.drawPileCount ?? 0),
      currentTurnPlayerId: st.currentTurnPlayerId ? String(st.currentTurnPlayerId) : null,
      turnActionCompleted: Boolean(st.turnActionCompleted),
      burstAvailable: Boolean(st.burstAvailable),
      activeDiscardId: Number(st.activeDiscardId ?? 0) || null,
      topDiscardCard,
      myPendingDraw,
      pendingTransfer: st.pendingTransferFrom
        ? {
            fromPlayerId: String(st.pendingTransferFrom),
            toPlayerId: String(st.pendingTransferTo),
            targetSlotIndex: Number(st.pendingTransferTargetSlot),
          }
        : null,
      players,
      scores,
      winnerIds: Array.from((st.winnerIds as Iterable<string> | undefined) ?? []),
    };
  };

  const pendingAcks = new Map<number, (r: { accepted: boolean; duplicate?: boolean; reason?: string }) => void>();
  let nextAckId = 1;
  const stateWaiters = new Set<() => void>();

  const client: UnifiedClient = {
    playerId,
    latestState: null,
    inspectResults: [],
    publicEvents: [],
    rawPayloads: [],
    kickedReason: null,
    sendAction(action, requestId) {
      const ackId = nextAckId++;
      const reqId = requestId ?? `${playerId}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pendingAcks.delete(ackId);
          reject(new Error('Colyseus action ack timeout'));
        }, 5000);
        pendingAcks.set(ackId, (res) => {
          clearTimeout(timer);
          resolve(res);
        });
        room.send('action', { ackId, requestId: reqId, action });
      });
    },
    async disconnect() {
      await room.leave();
    },
    waitForState(predicate, timeoutMs = 4000) {
      if (client.latestState && predicate(client.latestState)) {
        return Promise.resolve(client.latestState);
      }
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          stateWaiters.delete(check);
          reject(new Error(`waitForState timeout for ${playerId}`));
        }, timeoutMs);
        const check = () => {
          if (client.latestState && predicate(client.latestState)) {
            clearTimeout(timer);
            stateWaiters.delete(check);
            resolve(client.latestState);
          }
        };
        stateWaiters.add(check);
      });
    },
  };

  room.onMessage('action_ack', (msg: { ackId?: number; requestId?: string; accepted: boolean; duplicate?: boolean; reason?: string }) => {
    if (msg.ackId !== undefined && pendingAcks.has(msg.ackId)) {
      const fn = pendingAcks.get(msg.ackId)!;
      pendingAcks.delete(msg.ackId);
      fn(msg);
    }
  });
  room.onMessage('inspect_result', (ev) => {
    client.rawPayloads.push({ event: 'inspect_result', data: ev });
    client.inspectResults.push(ev);
  });
  room.onMessage('public_event', (ev) => {
    client.rawPayloads.push({ event: 'public_event', data: ev });
    client.publicEvents.push(ev);
  });
  room.onMessage('kicked', (d: { reason: string }) => {
    client.kickedReason = d.reason;
  });

  room.onStateChange((st) => {
    // Capture plain JSON snapshot of what this client's Colyseus SDK actually decoded
    const decodedObj: Record<string, unknown> = {};
    const playersObj: Record<string, unknown> = {};
    (st.players as Map<string, Record<string, unknown>>).forEach((p, id) => {
      playersObj[id] = {
        id: p.id,
        initialPeeksRemaining: p.initialPeeksRemaining,
        hasPendingDraw: p.hasPendingDraw,
        pendingDrawCard: p.pendingDrawCard
          ? {
              id: (p.pendingDrawCard as Record<string, unknown>).id,
              suit: (p.pendingDrawCard as Record<string, unknown>).suit,
              rank: (p.pendingDrawCard as Record<string, unknown>).rank,
            }
          : undefined,
        slots: Array.from((p.slots as Array<Record<string, unknown>>) ?? []).map((s) => ({
          slotIndex: s.slotIndex,
          occupied: s.occupied,
          hasRevealedCard: s.hasRevealedCard,
          revealedCard: s.revealedCard
            ? {
                id: (s.revealedCard as Record<string, unknown>).id,
                suit: (s.revealedCard as Record<string, unknown>).suit,
                rank: (s.revealedCard as Record<string, unknown>).rank,
              }
            : undefined,
        })),
      };
    });
    decodedObj.phase = st.phase;
    decodedObj.players = playersObj;
    client.rawPayloads.push({ event: 'colyseus_state', data: decodedObj });

    client.latestState = toSnapshot(st as unknown as Record<string, unknown>);
    for (const w of stateWaiters) w();
  });

  await client.waitForState((s) => s.players.length > 0);
  return client;
}
