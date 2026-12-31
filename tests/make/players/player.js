// The smallest way to talk to a player: one greeting, requests, and events in both directions.

/** What came with the welcome, or `null` without a player. */
export let welcome = null;
/** The way to the player, or `null` without one. */
export let player = null;

let greeting;

/** Says hello once, and waits at most two seconds for the welcome. */
export function greet() {
  return (greeting ??= new Promise((done) => {
    if (window.parent === window) return done(null);
    setTimeout(done, 2000, null);
    addEventListener('message', function listen({ source, data, ports }) {
      if (source !== window.parent || data?.ayr !== 'welcome') return;
      removeEventListener('message', listen);
      if (data.version === null || !ports[0]) return done(null);
      welcome = data;
      player = talk(ports[0]);
      done(welcome);
    });
    window.parent.postMessage({ ayr: 'hello', versions: [1] }, '*');
  }));
}

function talk(port) {
  let last = 0;
  const open = new Map();
  const listeners = [];
  port.onmessage = ({ data }) => {
    if (data?.event) for (const listen of listeners) listen(data.event, data.with ?? {});
    const answer = open.get(data?.id);
    if (!answer) return;
    open.delete(data.id);
    if (data.error) answer.fail(new Error(`${data.error.code}: ${data.error.message ?? ''}`));
    else answer.done(data.result);
  };
  return {
    ask: (request, about = {}) =>
      new Promise((done, fail) => {
        open.set((last += 1), { done, fail });
        port.postMessage({ id: last, request, with: about });
      }),
    say: (event, about = {}) => port.postMessage({ event, with: about }),
    listen: (listener) => listeners.push(listener),
  };
}
