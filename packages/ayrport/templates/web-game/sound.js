// The sounds, made by the browser. With recordings, decode them here and start them in `play`.
const NOTES = {
  lantern: [660, 880],
  bump: [90, 60],
  won: [523, 659, 784, 1047],
  lost: [392, 330, 262],
};

export function sounds() {
  const context = new AudioContext();
  let on = true;
  let audible = false;
  const listen = () => (on && audible ? context.resume() : context.suspend());

  return {
    /** What the player and the browser allow. */
    allow(now) {
      audible = now;
      listen();
    },
    /** What the person chose. */
    turn(now) {
      on = now;
      listen();
    },
    play(name) {
      if (context.state !== 'running') return;
      NOTES[name].forEach((frequency, i) => {
        const start = context.currentTime + i * 0.11;
        const tone = new OscillatorNode(context, {
          frequency,
          type: name === 'bump' ? 'triangle' : 'sine',
        });
        const volume = new GainNode(context, { gain: 0 });
        volume.gain.setValueAtTime(0, start);
        volume.gain.linearRampToValueAtTime(name === 'bump' ? 0.4 : 0.16, start + 0.01);
        volume.gain.exponentialRampToValueAtTime(0.001, start + 0.4);
        tone.connect(volume).connect(context.destination);
        tone.start(start);
        tone.stop(start + 0.45);
      });
    },
  };
}
