import { createServer } from 'node:http';
import { RoomManager } from './application/roomManager.js';
import { createHttpHandler } from './adapters/httpRoutes.js';
import { attachSocketGateway } from './adapters/socketGateway.js';

export function startKabboServer(port = 0) {
  let emitStateFn: (
    roomCode: string,
    playerId: string,
    state: unknown,
    events: unknown[],
  ) => void = () => {};
  let kickSocketFn: (socketId: string, reason: string) => void = () => {};

  const roomManager = new RoomManager({
    onEmitState: (roomCode, playerId, state, events) =>
      emitStateFn(roomCode, playerId, state, events),
    onKickSocket: (socketId, reason) => kickSocketFn(socketId, reason),
  });

  const httpServer = createServer(createHttpHandler(roomManager));
  const gateway = attachSocketGateway(httpServer, roomManager);
  emitStateFn = gateway.emitState;
  kickSocketFn = gateway.kickSocket;

  return new Promise<{
    port: number;
    close: () => Promise<void>;
    roomManager: RoomManager;
  }>((resolve) => {
    httpServer.listen(port, '127.0.0.1', () => {
      const addr = httpServer.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve({
        port: actualPort,
        roomManager,
        close: async () => {
          roomManager.disposeAll();
          await gateway.io.close();
          await new Promise<void>((res) => httpServer.close(() => res()));
        },
      });
    });
  });
}
