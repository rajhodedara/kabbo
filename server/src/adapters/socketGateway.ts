import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { LIMITS, type ActionAck } from '@kabbo/shared';
import type { RoomManager } from '../application/roomManager.js';
import { actionEnvelopeSchema, SlidingWindowLimiter } from './validation.js';

export function attachSocketGateway(
  httpServer: HttpServer,
  roomManager: RoomManager,
  options: { allowedOrigins?: string[]; now?: () => number } = {},
) {
  const io = new SocketIOServer(httpServer, {
    maxHttpBufferSize: LIMITS.maxPayloadBytes,
    ...(options.allowedOrigins ? { cors: { origin: options.allowedOrigins } } : {}),
    // connectionStateRecovery intentionally disabled: reauthenticate and project afresh
  });

  const actionLimiter = new SlidingWindowLimiter(LIMITS.actionsPerSecondPerSeat, 1000);
  const now = options.now ?? (() => Date.now());
  const socketsByPlayer = new Map<string, Socket>();

  io.use((socket, next) => {
    const auth = socket.handshake.auth as { roomCode?: unknown; sessionToken?: unknown } | undefined;
    if (
      !auth ||
      typeof auth.roomCode !== 'string' ||
      typeof auth.sessionToken !== 'string'
    ) {
      return next(new Error('UNAUTHORIZED'));
    }
    const verified = roomManager.authenticate(auth.roomCode, auth.sessionToken);
    if (!verified) {
      return next(new Error('UNAUTHORIZED'));
    }
    socket.data.roomCode = verified.entry.roomCode;
    socket.data.playerId = verified.playerId;
    socket.data.controller = verified.entry.controller;
    next();
  });

  io.on('connection', async (socket) => {
    const playerId = socket.data.playerId as string;
    const controller = socket.data.controller as NonNullable<
      ReturnType<RoomManager['authenticate']>
    >['entry']['controller'];

    socketsByPlayer.set(playerId, socket);
    const snapshot = await controller.bindSocket(playerId, socket.id);
    socket.emit('bind', {
      playerId,
      nextActionSeq: controller.getNextActionSeq(playerId),
      state: snapshot,
    });

    socket.on('action', async (rawPayload: unknown, ack?: (res: ActionAck) => void) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      const parsed = actionEnvelopeSchema.safeParse(rawPayload);
      if (!parsed.success) {
        reply({
          requestId: '00000000-0000-0000-0000-000000000000',
          matchId: 0,
          accepted: false,
          reason: 'INVALID_PAYLOAD',
          stateRevision: 0,
        });
        return;
      }

      if (!actionLimiter.allow(playerId, now())) {
        reply({
          requestId: parsed.data.requestId,
          matchId: parsed.data.matchId,
          accepted: false,
          reason: 'RATE_LIMITED',
          stateRevision: 0,
        });
        return;
      }

      const result = await controller.enqueueAction(socket.id, parsed.data);
      reply(result);
    });

    socket.on('disconnect', () => {
      if (socketsByPlayer.get(playerId)?.id === socket.id) {
        socketsByPlayer.delete(playerId);
      }
      void controller.unbindSocket(socket.id);
    });
  });

  return {
    io,
    emitState: (_roomCode: string, playerId: string, state: unknown, events: unknown[]) => {
      const sock = socketsByPlayer.get(playerId);
      if (sock) {
        sock.emit('state', { state, events });
      }
    },
    kickSocket: (socketId: string, reason: string) => {
      const sock = io.sockets.sockets.get(socketId);
      if (sock) {
        sock.emit('kicked', { reason });
        sock.disconnect(true);
      }
    },
  };
}
