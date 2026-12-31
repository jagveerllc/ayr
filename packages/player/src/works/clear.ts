// The server helps to take away what works leave. This is for the first page at a work's address and for the player's page,
// because each host has to be asked for itself: Firefox takes away only the cookies of the host that answers, and those of the
// whole domain belong to the player's own.
import { type CLEAR, WIPE } from './protocol.js';

/**
 * Says whether the server has answered. Without a network it doesn't, but for one on this computer, which is quick. An answer
 * to WIPE that comes late would take away what the next work has left by then, and the worker that it needs. So this waits long
 * for it, and the server is asked for it only when it has just answered to CLEAR.
 */
export const askServer = (address: typeof CLEAR | typeof WIPE): Promise<boolean> =>
  fetch(address + crypto.randomUUID(), {
    method: address === WIPE ? 'DELETE' : 'GET',
    cache: 'no-store',
    signal: AbortSignal.timeout(address === WIPE ? 30_000 : navigator.onLine ? 3000 : 300),
  }).then(
    ({ status }) => status === 204,
    () => false
  );
