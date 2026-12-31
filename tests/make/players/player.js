// The smallest way to talk to a player: one greeting, requests, and events in both directions.

/** What came with the welcome, or `null` without a player. */
export let welcome = null;
/** The way to the player, or `null` without one. */
export let player = null;

let greeting;
const listeners = [];

/** Calls `listener` with each event of the player, and with `welcome` when that comes only after the two seconds. */
export const listen = (listener) => listeners.push(listener);
const tell = (event, about) => {
  for (const listener of listeners) listener(event, about);
};

/** Says hello once, and waits at most two seconds for the welcome. A player that comes later still counts. */
export function greet() {
  return (greeting ??= new Promise((done) => {
    if (window.parent === window) return done(null);
    let late = false;
    setTimeout(() => {
      late = true;
      done(null);
    }, 2000);
    addEventListener('message', function hear({ source, data, ports }) {
      if (source !== window.parent || data?.ayr !== 'welcome') return;
      removeEventListener('message', hear);
      if (data.version === null || !ports[0]) return done(null);
      welcome = data;
      player = talk(ports[0]);
      if (late) tell('welcome', welcome);
      done(welcome);
    });
    window.parent.postMessage({ ayr: 'hello', versions: [1] }, '*');
  }));
}

function talk(port) {
  let last = 0;
  const open = new Map();
  port.onmessage = ({ data }) => {
    if (data?.event) tell(data.event, data.with ?? {});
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
  };
}
