import { startKabboServer } from './index.js';
import { logOperation } from './adapters/logger.js';
import { fileURLToPath } from 'node:url';

try {
  const port = Number(process.env.PORT ?? 3001);
  const release = process.env.NODE_ENV === 'production';
  const origin = process.env.KABBO_ALLOWED_ORIGINS;
  const operatorToken = process.env.KABBO_OPERATOR_TOKEN;
  const trustedProxyIp = process.env.KABBO_TRUSTED_PROXY_IP;
  const loadMode = process.argv.includes('--isolated-load');
  if (release && !origin) throw new Error('Production requires explicit allowed origins');
  if (operatorToken && operatorToken.length < 32) throw new Error('Operator token is too short');
  const srv = await startKabboServer(port, {
    host: process.env.KABBO_BIND ?? '127.0.0.1',
    ...(release ? { staticDirectory: fileURLToPath(new URL('../../client/dist/', import.meta.url)) } : {}),
    ...(operatorToken ? { operatorToken } : {}),
    ...(trustedProxyIp ? { trustedProxyIp } : {}),
    ...(loadMode ? { loadMode, bootstrapPerMinutePerIp: 1000 } : {}),
  });
  logOperation('listening');

  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    try {
      await srv.close();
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
