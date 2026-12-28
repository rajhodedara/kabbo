type OperationalEvent = 'listening' | 'stopped' | 'startup_failed' | 'shutdown_failed' |
  'request_failed' | 'room_corrupted';

// The call sites cannot attach room, player, request, or exception data.
export function logOperation(event: OperationalEvent, output = console.log): void {
  output(JSON.stringify({ time: new Date().toISOString(), event }));
}
