import { io, type Socket } from 'socket.io-client';
import type { ActionAck, ClientAction, ProjectedGameState } from '@kabbo/shared';

export interface RoomSession {
  roomCode: string;
  playerId: string;
  sessionToken: string;
}

export interface StateUpdateMeta {
  authoritative: boolean;
}

export interface SessionConnectionHandlers {
  onState: (state: ProjectedGameState, meta?: StateUpdateMeta) => void;
  onKicked: (reason: string) => void;
  onConnectionChange?: (connected: boolean) => void;
  onConnectError?: (reason: string) => void;
}

export interface SessionConnection {
  isConnected(): boolean;
  getBindingGeneration(): number;
  connect(session: RoomSession, handlers: SessionConnectionHandlers): void;
  sendAction(matchId: number, action: ClientAction, turnId?: number): Promise<ActionAck | null>;
  syncClock(): Promise<{ serverNowMs: number } | null>;
  resync(): Promise<ProjectedGameState | null>;
  disconnect(): void;
}

const STORAGE_KEY_PREFIX = 'kabbo:session:';
const ACTIVE_ROOM_KEY = 'kabbo:activeRoom';

export function saveRoomSession(session: RoomSession): void {
  const code = session.roomCode.toUpperCase();
  sessionStorage.setItem(`${STORAGE_KEY_PREFIX}${code}`, JSON.stringify(session));
  sessionStorage.setItem(ACTIVE_ROOM_KEY, code);
}

export function loadRoomSession(roomCode: string): RoomSession | null {
  const raw = sessionStorage.getItem(`${STORAGE_KEY_PREFIX}${roomCode.toUpperCase()}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as RoomSession;
  } catch {
    return null;
  }
}

export function loadActiveRoomSession(): RoomSession | null {
  const activeCode = sessionStorage.getItem(ACTIVE_ROOM_KEY);
  if (!activeCode) return null;
  return loadRoomSession(activeCode);
}

export function clearRoomSession(roomCode: string): void {
  const code = roomCode.toUpperCase();
  sessionStorage.removeItem(`${STORAGE_KEY_PREFIX}${code}`);
  if (sessionStorage.getItem(ACTIVE_ROOM_KEY) === code) {
    sessionStorage.removeItem(ACTIVE_ROOM_KEY);
  }
}

function matchesScope(
  incoming: ProjectedGameState,
  roomCode: string | undefined,
  viewerId: string | undefined,
): boolean {
  if (roomCode !== undefined && incoming.roomCode !== undefined && incoming.roomCode !== roomCode) {
    return false;
  }
  if (viewerId !== undefined && incoming.viewerId !== undefined && incoming.viewerId !== viewerId) {
    return false;
  }
  return true;
}

export class KabboClientConnection implements SessionConnection {
  private socket: Socket | null = null;
  private nextSeq = 1;
  private connected = false;
  private bound = false;
  private liveMatchId = 0;
  private epoch = 0;
  private bindingGeneration = 0;
  private boundRoomCode: string | undefined;
  private boundViewerId: string | undefined;

  isConnected(): boolean {
    return this.connected && this.bound;
  }

  getBindingGeneration(): number {
    return this.bindingGeneration;
  }

  connect(session: RoomSession, handlers: SessionConnectionHandlers): void {
    this.disconnect();
    const myEpoch = ++this.epoch;
    const expectedRoomCode = session.roomCode;
    const expectedViewerId = session.playerId;

    const sock = io({
      auth: {
        roomCode: session.roomCode,
        playerId: session.playerId,
        sessionToken: session.sessionToken,
      },
    });
    this.socket = sock;

    sock.on('connect', () => {
      if (this.epoch !== myEpoch) return;
      this.connected = true;
      this.bound = false;
    });

    sock.on('disconnect', () => {
      if (this.epoch !== myEpoch) return;
      this.connected = false;
      this.bound = false;
      this.bindingGeneration++;
      handlers.onConnectionChange?.(false);
    });

    sock.on('connect_error', (err: Error) => {
      if (this.epoch !== myEpoch) return;
      this.connected = false;
      this.bound = false;
      handlers.onConnectionChange?.(false);
      handlers.onConnectError?.(err.message);
    });

    sock.on(
      'bind',
      (payload: { nextActionSeq: number; state: ProjectedGameState }) => {
        if (this.epoch !== myEpoch) return;
        if (!matchesScope(payload.state, expectedRoomCode, expectedViewerId)) return;

        this.connected = true;
        this.bound = true;
        this.bindingGeneration++;
        this.boundRoomCode = payload.state.roomCode ?? expectedRoomCode;
        this.boundViewerId = payload.state.viewerId ?? expectedViewerId;
        this.liveMatchId = payload.state.matchId;
        this.nextSeq = payload.nextActionSeq;
        handlers.onConnectionChange?.(true);
        handlers.onState(payload.state, { authoritative: true });
      },
    );

    sock.on('state', (payload: { state: ProjectedGameState }) => {
      if (this.epoch !== myEpoch || !this.bound) return;
      if (!matchesScope(payload.state, this.boundRoomCode, this.boundViewerId)) return;
      if (payload.state.matchId >= this.liveMatchId) {
        this.liveMatchId = payload.state.matchId;
      }
      handlers.onState(payload.state, { authoritative: false });
    });

    sock.on('kicked', (payload: { reason: string }) => {
      if (this.epoch !== myEpoch) return;
      this.connected = false;
      this.bound = false;
      this.boundRoomCode = undefined;
      this.boundViewerId = undefined;
      this.epoch++;
      sock.removeAllListeners?.();
      sock.disconnect();
      if (this.socket === sock) {
        this.socket = null;
      }
      handlers.onConnectionChange?.(false);
      handlers.onKicked(payload.reason);
    });
  }

  sendAction(matchId: number, action: ClientAction, turnId?: number): Promise<ActionAck | null> {
    return new Promise((resolve) => {
      if (!this.socket || !this.isConnected() || matchId !== this.liveMatchId) {
        resolve(null);
        return;
      }
      const myEpoch = this.epoch;
      const generation = this.bindingGeneration;
      const submittingMatchId = matchId;
      const requestId = crypto.randomUUID();
      const seq = this.nextSeq++;
      this.socket.timeout(5000).emit(
        'action',
        {
          requestId,
          matchId,
          actionSeq: seq,
          ...(turnId !== undefined ? { turnId } : {}),
          action,
        },
        (err: Error | null, ack?: ActionAck) => {
          const expectedMatchId = action.type === 'START_MATCH' && ack?.accepted
            ? submittingMatchId + 1
            : submittingMatchId;
          if (err || !ack || this.epoch !== myEpoch ||
              this.bindingGeneration !== generation || ack.requestId !== requestId ||
              ack.matchId !== expectedMatchId || this.liveMatchId !== expectedMatchId) {
            resolve(null);
            return;
          }
          resolve(ack);
        },
      );
    });
  }

  syncClock(): Promise<{ serverNowMs: number } | null> {
    return new Promise((resolve) => {
      if (!this.socket || !this.connected || !this.bound) {
        resolve(null);
        return;
      }
      const myEpoch = this.epoch;
      const generation = this.bindingGeneration;
      this.socket.timeout(5000).emit('clock_sync', (err: Error | null, res?: { serverNowMs: number }) => {
        if (err || !res || this.epoch !== myEpoch || this.bindingGeneration !== generation) {
          resolve(null);
          return;
        }
        resolve(res);
      });
    });
  }

  resync(): Promise<ProjectedGameState | null> {
    return new Promise((resolve) => {
      if (!this.socket || !this.connected || !this.bound) {
        resolve(null);
        return;
      }
      const myEpoch = this.epoch;
      const generation = this.bindingGeneration;
      this.socket.timeout(5000).emit('resync', (err: Error | null, res?: { state: ProjectedGameState } | null) => {
        if (err || this.epoch !== myEpoch || this.bindingGeneration !== generation || !res?.state) {
          resolve(null);
          return;
        }
        if (!matchesScope(res.state, this.boundRoomCode, this.boundViewerId)) {
          resolve(null);
          return;
        }
        if (res.state.matchId >= this.liveMatchId) {
          this.liveMatchId = res.state.matchId;
        }
        resolve(res.state);
      });
    });
  }

  disconnect(): void {
    this.epoch++;
    this.connected = false;
    this.bound = false;
    this.boundRoomCode = undefined;
    this.boundViewerId = undefined;
    if (this.socket) {
      const sock = this.socket;
      this.socket = null;
      sock.removeAllListeners?.();
      sock.disconnect();
    }
  }
}
