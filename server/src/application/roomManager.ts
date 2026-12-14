import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { GameConfig, ProjectedGameState, PublicEvent } from '@kabbo/shared';
import { RoomController } from './roomController.js';

export interface SessionRecord {
  roomCode: string;
  playerId: string;
  token: string;
}

export interface RoomEntry {
  roomCode: string;
  controller: RoomController;
  tokens: Map<string, string>; // token -> playerId
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class RoomManager {
  private readonly rooms = new Map<string, RoomEntry>();

  constructor(
    private readonly hooks: {
      now?: () => number;
      onEmitState: (
        roomCode: string,
        playerId: string,
        state: ProjectedGameState,
        events: PublicEvent[],
      ) => void;
      onKickSocket: (socketId: string, reason: string) => void;
    },
  ) {}

  async createRoom(
    nickname: string,
    config?: GameConfig,
  ): Promise<SessionRecord> {
    const roomCode = this.generateUniqueCode();
    const playerId = randomUUID();
    const token = randomBytes(32).toString('hex');

    const controller = new RoomController({
      roomCode,
      ...(config !== undefined ? { config } : {}),
      now: this.hooks.now ?? (() => Date.now()),
      randomInt: (upper) => randomInt(upper),
      randomId: () => randomUUID(),
      onEmitState: (pid, state, events) =>
        this.hooks.onEmitState(roomCode, pid, state, events),
      onKickSocket: this.hooks.onKickSocket,
    });

    const entry: RoomEntry = {
      roomCode,
      controller,
      tokens: new Map([[token, playerId]]),
    };
    this.rooms.set(roomCode, entry);

    await controller.enqueueInternal({
      type: 'JOIN_LOBBY',
      playerId,
      nickname,
    });

    return { roomCode, playerId, token };
  }

  async joinRoom(
    roomCode: string,
    nickname: string,
  ): Promise<{ ok: true; session: SessionRecord } | { ok: false; status: number; error: string }> {
    const entry = this.rooms.get(roomCode.toUpperCase());
    if (!entry) {
      return { ok: false, status: 404, error: 'ROOM_NOT_FOUND' };
    }
    if (entry.controller.getPhase() !== 'LOBBY') {
      return { ok: false, status: 409, error: 'MATCH_ALREADY_STARTED' };
    }
    if (entry.controller.getPlayerCount() >= 6) {
      return { ok: false, status: 409, error: 'ROOM_FULL' };
    }

    const playerId = randomUUID();
    const token = randomBytes(32).toString('hex');
    entry.tokens.set(token, playerId);

    await entry.controller.enqueueInternal({
      type: 'JOIN_LOBBY',
      playerId,
      nickname,
    });

    return { ok: true, session: { roomCode: entry.roomCode, playerId, token } };
  }

  authenticate(roomCode: string, token: string): { entry: RoomEntry; playerId: string } | null {
    const entry = this.rooms.get(roomCode.toUpperCase());
    if (!entry) return null;
    const playerId = entry.tokens.get(token);
    if (!playerId) return null;
    return { entry, playerId };
  }

  disposeAll(): void {
    for (const entry of this.rooms.values()) {
      entry.controller.dispose();
    }
    this.rooms.clear();
  }

  private generateUniqueCode(): string {
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_CHARS[randomInt(CODE_CHARS.length)]!;
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('ROOM_CODE_EXHAUSTED');
  }
}
