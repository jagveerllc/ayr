// Plays the recording of a scene. A story can bring a StoryAudio of its own instead, see the guide of the template.

export function mount({ onEnded, onError }) {
  // One element for all scenes: a browser that let it play once, after a click, lets it play again.
  const audio = new Audio();
  audio.preload = 'none';
  audio.preservesPitch = true;
  let source;
  let attempt = 0;
  let playing = false;

  function pause() {
    attempt++;
    playing = false;
    audio.pause();
  }

  audio.addEventListener('ended', () => {
    if (!playing) return;
    playing = false;
    onEnded();
  });
  audio.addEventListener('error', () => {
    // When it fails before it plays, play() says so.
    if (!playing) return;
    playing = false;
    onError(audio.error);
  });

  function setRate(rate) {
    audio.defaultPlaybackRate = rate;
    audio.playbackRate = rate;
  }

  return {
    async play(scene, offsetSeconds, rate) {
      pause();
      const mine = attempt;
      if (source !== scene.audio || audio.error) audio.src = source = scene.audio;
      setRate(rate);
      audio.currentTime = offsetSeconds;
      try {
        await audio.play();
        if (mine === attempt) playing = true;
      } catch (error) {
        // Another scene can come while this one loads.
        if (mine === attempt) throw error;
      }
    },
    pause,
    stop: pause,
    setRate,
    getTime: () => audio.currentTime,
  };
}
