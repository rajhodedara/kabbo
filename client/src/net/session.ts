import { io, type Socket } from 'socket.io-client';
import type { ActionAck, ClientAction, ProjectedGameState } from '@kabbo/shared';

export interface RoomSession {
  roomCode: string;
  playerId: string;
  sessionToken: string;
}

const STORAGE_KEY_PREFIX = 'kabbo:session:';

export function saveRoomSession(session: RoomSession): void {
  sessionStorage.setItem(
    `${STORAGE_KEY_PREFIX}${session.roomCode}`,
    JSON.stringify(session),
  );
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

export function clearRoomSession(roomCode: string): void {
  sessionStorage.removeItem(`${STORAGE_KEY_PREFIX}${roomCode.toUpperCase()}`);
}

export class KabboClientConnection {
  private socket: Socket | null = null;
  private nextSeq = 1;

  connect(
    session: RoomSession,
    handlers: {
      onState: (state: ProjectedGameState) => void;
      onKicked: (reason: string) => void;
    },
  ): void {
    this.disconnect();
    const sock = io({
      auth: {
        roomCode: session.roomCode,
        playerId: session.playerId,
        sessionToken: session.sessionToken,
      },
    });
    this.socket = sock;

    sock.on(
      'bind',
      (payload: { nextActionSeq: number; state: ProjectedGameState }) => {
        this.nextSeq = payload.nextActionSeq;
        handlers.onState(payload.state);
      },
    );

    sock.on('state', (payload: { state: ProjectedGameState }) => {
      handlers.onState(payload.state);
    });

    sock.on('kicked', (payload: { reason: string }) => {
      handlers.onKicked(payload.reason);
    });
  }

  sendAction(matchId: number, action: ClientAction): Promise<ActionAck> {
    return new Promise((resolve) => {
      if (!this.socket) {
        resolve({
          requestId: '00000000-0000-0000-0000-000000000000',
          matchId,
          accepted: false,
          reason: 'UNAUTHORIZED',
          stateRevision: 0,
        });
        return;
      }
      const seq = this.nextSeq++;
      this.socket.emit(
        'action',
        {
          requestId: crypto.randomUUID(),
          matchId,
          actionSeq: seq,
          action,
        },
        (ack: ActionAck) => resolve(ack),
      );
    });
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }
}
