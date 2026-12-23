import { mkdir } from 'node:fs/promises';
import { createClipServer } from './server.ts';

const suwayomiUrl = process.env.SUWAYOMI_URL || 'http://localhost:4567';
const dataDir = process.env.DATA_DIR || './data';
const port = Number(process.env.PORT || 4568);
const DAY_MS = 24 * 60 * 60 * 1000;

await mkdir(dataDir, { recursive: true });
const { server, store } = createClipServer({ suwayomiUrl, dataDir });

setInterval(() => {
  store.purgeAll().catch((error: unknown) => console.error('Purge failed:', error));
}, DAY_MS).unref();

server.listen(port, () => console.log(`Clips service listening on port ${port}`));

// As PID 1 in its container, a signal without a handler would be ignored.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    console.log(`${signal} received, shutting down`);
    server.close();
    server.closeIdleConnections();
    setTimeout(() => server.closeAllConnections(), 5000).unref();
  });
}
