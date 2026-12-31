// Where the player lives in this app: addresses that only exist here. The app answers them itself, with the same headers as a
// server for the player, so nothing listens on a port. Everything else that a page asks for is refused, whatever gets past the
// headers.
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { type Session, app, session as sessions } from 'electron';
import { answersFor } from '../../../packages/player/dist/answers.js';
import { CLEAR, SLOTS, WIPE, slotOrigin } from '../../../packages/player/dist/hosting.js';
import { mayFill } from './full-screen.js';

/**
 * No domain ends like this, so each address of a work is a website of its own for the browser: works have a process of their
 * own, and no cookie goes from one to another. What people keep belongs to this address, so it never changes.
 */
const PLAYER = 'https://player';

/** Without this file, the page doesn't keep itself: it is here anyway, and always the newest. */
const PAGE_WORKER = '/sw.js';
/** It is made here, because Node loads its part for answers with the first one, and the first page must not wait for that. */
const NOT_HERE = new Response(null, { status: 404 });

/** What the browser asks a person before a page may do it. A page of the player needs these, and nothing else is ever allowed. */
const ALLOWED = new Set(['fullscreen', 'pointerLock', 'persistent-storage']);

// The names of all other computers stay unknown to the whole app: these two are where newer versions are (updates.ts).
app.commandLine.appendSwitch(
  'host-resolver-rules',
  'MAP * ~NOTFOUND, EXCLUDE github.com, EXCLUDE *.githubusercontent.com'
);
// Each session would get a dictionary from the internet, also when no window checks what somebody writes.
app.on('session-created', (session) => {
  session.setSpellCheckerLanguages([]);
  session.setSpellCheckerEnabled(false);
});

export interface PlayerSession {
  session: Session;
  origin: string;
  /** Lets the player have a file. The address that it gives opens it there. */
  give(path: string): string;
}

export async function openSession(): Promise<PlayerSession> {
  const session = sessions.fromPartition('persist:player');
  const { to, give } = await answersFor(PLAYER);
  const origins = new Set([
    PLAYER,
    ...Array.from({ length: SLOTS }, (_, n) => slotOrigin(PLAYER, n)),
  ]);

  // Works show themselves in the person's language when they can. The app has its own words only in English.
  const languages = app.getPreferredSystemLanguages();
  if (languages.length) session.setUserAgent(session.getUserAgent(), languages.join());

  // Nothing is at this address. The last part is for this computer's own addresses, which go past a proxy otherwise.
  await session.setProxy({
    mode: 'fixed_servers',
    proxyRules: 'http://127.0.0.1:9',
    proxyBypassRules: '<-loopback>',
  });
  session.webRequest.onBeforeRequest(({ url }, answer) => {
    const { origin, protocol } = new URL(url);
    answer({ cancel: protocol !== 'data:' && !origins.has(origin) });
  });
  session.setPermissionRequestHandler(async (page, permission, answer) => {
    answer(permission === 'fullscreen' ? await mayFill(page) : ALLOWED.has(permission));
  });
  session.setPermissionCheckHandler((_, permission) => ALLOWED.has(permission));
  session.setDevicePermissionHandler(() => false);
  session.on('will-download', (event, item) => {
    if (!item.getURL().startsWith(`blob:${PLAYER}/`)) event.preventDefault();
  });

  session.protocol.handle('https', async ({ url, method }) => {
    const { origin, host, pathname: path } = new URL(url);
    if (origin === PLAYER && path === PAGE_WORKER) return NOT_HERE.clone();
    const { status, headers, body } = await to({ host, path, method });
    // The browser does this for the headers of a server. These answers don't come from one.
    if (status === 204 && path.startsWith(CLEAR))
      await session.clearStorageData({ storages: ['cookies'] });
    if (status === 204 && path.startsWith(WIPE))
      await session.clearData({ origins: [origin], originMatchingMode: 'origin-in-all-contexts' });
    const bytes =
      body && 'path' in body
        ? (Readable.toWeb(createReadStream(body.path)) as ReadableStream<Uint8Array>)
        : (body as BodyInit | undefined);
    return new Response(bytes ?? null, { status, headers });
  });
  return { session, origin: PLAYER, give };
}
