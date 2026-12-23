import { once } from 'node:events';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('png body')]);
export const JPEG = Buffer.from('ffd8ffe000104a464946', 'hex');
export const WEBP = Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1');

export function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`));
  });
}

export async function close(server: Server): Promise<void> {
  if (!server.listening) return;
  server.close();
  server.closeAllConnections();
  await once(server, 'close');
}

/** The token "user-<n>" is user n; anything else is rejected. */
export function fakeSuwayomi(): Server {
  return createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const id = /^Bearer user-(\d+)$/.exec(req.headers.authorization ?? '')?.[1];
      if (id === undefined) return void res.writeHead(401).end();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: { user: { id: Number(id), username: `u${id}` } } }));
    });
  });
}
