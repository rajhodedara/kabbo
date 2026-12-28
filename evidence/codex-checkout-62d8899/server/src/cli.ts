import { startKabboServer } from './index.js';

const port = Number(process.env.PORT ?? 3001);
const srv = await startKabboServer(port);
console.log(`Kabbo server listening on http://127.0.0.1:${srv.port}`);

const shutdown = async () => {
  await srv.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
