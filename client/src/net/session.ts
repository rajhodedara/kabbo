import { io, type Socket } from 'socket.io-client';
import type { ActionAck, ClientAction, ProjectedGameState } from '@kabbo/shared';

export interface RoomSession {
  roomCode: string;
  playerId: string;
  sessionToken: string;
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

export class KabboClientConnection {
  private socket: Socket | null = null;
  private nextSeq = 1;
  private connected = false;
  private epoch = 0;

  isConnected(): boolean {
    return this.connected;
  }

  connect(
    session: RoomSession,
    handlers: {
      onState: (state: ProjectedGameState) => void;
      onKicked: (reason: string) => void;
      onConnectionChange?: (connected: boolean) => void;
      onConnectError?: (reason: string) => void;
    },
  ): void {
    this.disconnect();
    const myEpoch = ++this.epoch;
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
      handlers.onConnectionChange?.(true);
    });

    sock.on('disconnect', () => {
      if (this.epoch !== myEpoch) return;
      this.connected = false;
      handlers.onConnectionChange?.(false);
    });

    sock.on('connect_error', (err: Error) => {
      if (this.epoch !== myEpoch) return;
      this.connected = false;
      handlers.onConnectionChange?.(false);
      handlers.onConnectError?.(err.message);
    });

    sock.on(
      'bind',
      (payload: { nextActionSeq: number; state: ProjectedGameState }) => {
        if (this.epoch !== myEpoch) return;
        this.connected = true;
        this.nextSeq = payload.nextActionSeq;
        handlers.onConnectionChange?.(true);
        handlers.onState(payload.state);
      },
    );

    sock.on('state', (payload: { state: ProjectedGameState }) => {
      if (this.epoch !== myEpoch) return;
      handlers.onState(payload.state);
    });

    sock.on('kicked', (payload: { reason: string }) => {
      if (this.epoch !== myEpoch) return;
      this.connected = false;
      handlers.onConnectionChange?.(false);
      handlers.onKicked(payload.reason);
    });
  }

  sendAction(matchId: number, action: ClientAction, turnId?: number): Promise<ActionAck> {
    return new Promise((resolve) => {
      if (!this.socket || !this.connected) {
        resolve({
          requestId: '00000000-0000-0000-0000-000000000000',
          matchId,
          accepted: false,
          reason: 'UNAUTHORIZED',
          stateRevision: 0,
        });
        return;
      }
      const myEpoch = this.epoch;
      const requestId = crypto.randomUUID();
      const seq = this.nextSeq++;
      this.socket.emit(
        'action',
        {
          requestId,
          matchId,
          actionSeq: seq,
          ...(turnId !== undefined ? { turnId } : {}),
          action,
        },
        (ack: ActionAck) => {
          if (this.epoch !== myEpoch || ack.requestId !== requestId) {
            return;
          }
          resolve(ack);
        },
      );
    });
  }

  disconnect(): void {
    this.epoch++;
    this.connected = false;
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }
}
