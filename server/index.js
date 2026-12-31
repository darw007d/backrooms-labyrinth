import { networkInterfaces } from 'node:os';
import { createApp } from './app.js';

const env = process.env;
const app = createApp({
  dbFile: env.DB_FILE || undefined,
  maxPlayers: Number(env.MAX_PLAYERS) || undefined,
  worldSize: Number(env.WORLD_SIZE) || undefined,
  trustProxy: env.TRUST_PROXY === '1',
});
const port = await app.listen(Number(env.PORT) || 3000);

console.log(`Backrooms Labyrinth is open:\n  on this computer    http://localhost:${port}`);
for (const nets of Object.values(networkInterfaces())) {
  for (const n of nets) if (n.family === 'IPv4' && !n.internal) console.log(`  on the same Wi-Fi   http://${n.address}:${port}`);
}

let closing = false;
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    if (closing) return;
    closing = true;
    console.log('Saving everyone and closing...');
    await app.close();
    process.exit(0);
  });
}
