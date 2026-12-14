export interface GameConfig {
  maxPlayers: number;
  peekDurationMs: number;
  inspectionDurationMs: number;
  turnDurationMs: number;
  disconnectedTurnDurationMs: number;
  postActionDurationMs: number;
  preDrawLockDurationMs: number;
  transferDurationMs: number;
  finalBurstDurationMs: number;
  reconnectGraceDurationMs: number;
  seatReservationDurationMs: number;
}

export const DEFAULT_GAME_CONFIG: GameConfig = {
  maxPlayers: 6,
  peekDurationMs: 15000,
  inspectionDurationMs: 3000,
  turnDurationMs: 30000,
  disconnectedTurnDurationMs: 10000,
  postActionDurationMs: 3000,
  preDrawLockDurationMs: 1500,
  transferDurationMs: 10000,
  finalBurstDurationMs: 3000,
  reconnectGraceDurationMs: 90000,
  seatReservationDurationMs: 30000,
};

export const LIMITS = {
  maxPayloadBytes: 4096,
  nicknameMinLength: 1,
  nicknameMaxLength: 24,
  bootstrapPerMinutePerIp: 10,
  actionsPerSecondPerSeat: 20,
  dedupCacheSize: 500,
} as const;
