// What a server for the player answers: the headers of its page and of the addresses where works run. The server for tests
// uses it as it is, and the configuration of a web server is made from it.
import { CLOSED, type Headers } from './serving.js';
import { CLEAR, SLOTS, slotOrigin } from './works/protocol.js';

export { CLEAR, KEEPER, SLOTS, WIPE, WORKER, slotHeaders, slotOrigin } from './works/protocol.js';
export { NOTHING, type Headers } from './serving.js';

/** Files with a mark of what is in them in their name never change. */
export const isLasting = (path: string): boolean => /-[0-9A-Z]{8}\.\w+$/.test(path);

/**
 * The headers of the player's page and its files, at the origin `player`. An address that begins with `CLEAR` has no file and
 * answers with the status 204.
 */
export const pageHeaders = (player: string, path: string): Headers => ({
  'Content-Security-Policy': [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    // While a work plays, the page allows only that work's address (SEC-3).
    `frame-src ${Array.from({ length: SLOTS }, (_, n) => slotOrigin(player, n)).join(' ')}`,
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; '),
  // Nobody who opened this page, and nobody it opened, gets hold of it.
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': CLOSED,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  ...(path.startsWith(CLEAR)
    ? { 'Cache-Control': 'no-store', 'Clear-Site-Data': '"cookies"' }
    : { 'Cache-Control': isLasting(path) ? 'public, max-age=31536000, immutable' : 'no-cache' }),
});
