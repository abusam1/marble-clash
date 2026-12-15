import { createGameServer } from './app';
import { loadConfig } from './config';

const cfg = loadConfig();
const server = createGameServer(cfg);
server.http.listen(cfg.port, () => {
  console.log(`[marble-clash] server listening on :${cfg.port} (origins: ${cfg.clientOrigins.join(', ')})`);
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    await server.close();
    process.exit(0);
  });
}
