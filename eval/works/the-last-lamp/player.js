// Talks to the player around the work. Without one the work still runs, and nothing is kept.
let port = null;
let count = 0;
const waiting = new Map();
const acts = new Map();

/** Tells the player something, such as `ready` or `finished`. */
export const say = (event, given = {}) => port?.postMessage({ event, with: given });

/** Does something when the player says it, such as `pause`. */
export const on = (event, act) => acts.set(event, act);

/** Asks the player and answers with the result, or `null` when it can't. */
export const ask = (request, given = {}) =>
  new Promise((done) => {
    if (!port) return done(null);
    waiting.set(++count, done);
    port.postMessage({ id: count, request, with: given });
  });

/** The player's first message, or `null` when there is no player. */
export const welcome = new Promise((done) => {
  addEventListener('message', function hear({ source, data, ports }) {
    if (source !== parent || data?.ayr !== 'welcome') return;
    removeEventListener('message', hear);
    if (data.version === null) return done(null);
    port = ports[0];
    port.onmessage = ({ data: { id, result, event, with: given } }) => {
      if (event) acts.get(event)?.(given);
      else waiting.get(id)?.(result ?? null);
      waiting.delete(id);
    };
    done(data);
  });
  if (parent === window) return done(null);
  parent.postMessage({ ayr: 'hello', versions: [1] }, '*');
  setTimeout(done, 2000, null);
});
