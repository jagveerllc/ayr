// The server helps to take away what works leave. This is for the first page at a work's address and for the player's page,
// because each host has to be asked for itself: Firefox takes away only the cookies of the host that answers, and those of the
// whole domain belong to the player's own.
import { type CLEAR, WIPE } from './protocol.js';

/** Says whether the server has answered. Without a network it doesn't. */
export const askServer = (address: typeof CLEAR | typeof WIPE): Promise<boolean> =>
  Promise.race([
    fetch(address + crypto.randomUUID(), {
      method: address === WIPE ? 'DELETE' : 'GET',
      cache: 'no-store',
    }).then(
      ({ status }) => status === 204,
      () => false
    ),
    new Promise<false>((done) => setTimeout(done, navigator.onLine ? 3000 : 0, false)),
  ]);
