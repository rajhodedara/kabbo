import { startKabboServer } from './index.js';
import { logOperation } from './adapters/logger.js';
import { fileURLToPath } from 'node:url';

try {
  const port = Number(process.env.PORT ?? 3001);
  const release = process.env.NODE_ENV === 'production';
  // Render assigns the public hostname when it provisions the service.
  const origins = [process.env.KABBO_ALLOWED_ORIGINS, process.env.RENDER_EXTERNAL_URL]
    .flatMap(value => value?.split(',') ?? [])
    .map(value => value.trim())
    .filter(Boolean);
  const operatorToken = process.env.KABBO_OPERATOR_TOKEN;
  const trustedProxyIp = process.env.KABBO_TRUSTED_PROXY_IP;
  const loadMode = process.argv.includes('--isolated-load');
  if (release && !origins.length) throw new Error('Production requires explicit allowed origins');
  if (operatorToken && operatorToken.length < 32) throw new Error('Operator token is too short');
  const rawDrainGrace = process.env.DRAIN_GRACE_MS;
  const drainGraceMs =
    rawDrainGrace !== undefined && rawDrainGrace !== '' ? Number(rawDrainGrace) : 60_000;
  if (!Number.isFinite(drainGraceMs) || drainGraceMs < 0) {
    throw new Error('DRAIN_GRACE_MS must be a non-negative finite number');
  }
  const srv = await startKabboServer(port, {
    ...(origins.length ? { allowedOrigins: origins } : {}),
    host: process.env.KABBO_BIND ?? '127.0.0.1',
    drainGraceMs,
    ...(release ? { staticDirectory: fileURLToPath(new URL('../../client/dist/', import.meta.url)) } : {}),
    ...(operatorToken ? { operatorToken } : {}),
    ...(trustedProxyIp ? { trustedProxyIp } : {}),
    ...(loadMode ? { loadMode, bootstrapPerMinutePerIp: 1000 } : {}),
  });
  logOperation('listening');

  let stopping = false;
  let forcing = false;
  const shutdown = async () => {
    if (forcing) return;
    if (stopping) {
      forcing = true;
      try {
        await srv.close();
        logOperation('stopped');
      } catch {
        logOperation('shutdown_failed', console.error);
        process.exitCode = 1;
      }
      return;
    }
    stopping = true;
    try {
      await srv.drainAndClose(drainGraceMs);
      logOperation('stopped');
    } catch {
      logOperation('shutdown_failed', console.error);
      process.exitCode = 1;
    }
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
} catch {
  logOperation('startup_failed', console.error);
  process.exitCode = 1;
}
