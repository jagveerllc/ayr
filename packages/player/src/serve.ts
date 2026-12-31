/// <reference types="node" />
// Serves the player on this computer, for `ayrport play` and for tests. Only programs on this computer can reach it.
import { createReadStream } from 'node:fs';
import { type IncomingMessage, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type Answers, answersFor } from './answers.js';
import { NOTHING } from './hosting.js';

export { SITE } from './answers.js';

export interface PlayerServer extends Pick<Answers, 'give'> {
  /** The page of the player. */
  address: string;
  close(): Promise<void>;
}

/** Browsers find every name below localhost on this computer, and take it as secure. */
const HOST = 'player.localhost';

/** Fails with the code `EADDRINUSE` when something else has the port. */
export async function servePlayer({ port = 0 }: { port?: number } = {}): Promise<PlayerServer> {
  const server = createServer((request, response) => {
    answer(request, response).catch(() => response.destroy());
  });
  await new Promise<void>((ready, failed) =>
    server.once('error', failed).listen(port, '127.0.0.1', ready)
  );
  const player = `http://${HOST}:${(server.address() as AddressInfo).port}`;
  // Node answers these itself, without any header: a request that is too long, for example.
  server.on('clientError', (_, socket) => {
    if (socket.writable)
      socket.end(
        `HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Security-Policy: ${NOTHING}\r\n\r\n`
      );
  });
  const answers = answersFor(player);

  async function answer(request: IncomingMessage, response: ServerResponse) {
    const { url = '/', method = 'GET', headers: asked } = request;
    const path = url.replace(/[?#].*$/s, '');
    const { to } = await answers;
    const { status, headers, body } = await to({ host: asked.host ?? '', path, method });
    const isFile = body && 'path' in body;
    response.writeHead(status, {
      ...headers,
      ...(body && !isFile && { 'Content-Length': body.length }),
    });
    if (method === 'HEAD') return response.end();
    if (!isFile) return response.end(body);
    return createReadStream(body.path)
      .on('error', () => response.destroy())
      .pipe(response);
  }

  const { give } = await answers;
  return {
    address: `${player}/`,
    give,
    close: () =>
      new Promise((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}
