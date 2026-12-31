// What a work needs and this browser or this player doesn't have (RUN-14, VER-5).
import type { Contents } from '@jagveerllc/ayrport-file';

function hasWebgl2(): boolean {
  const context = document.createElement('canvas').getContext('webgl2');
  // Browsers have only a few of them at a time.
  context?.getExtension('WEBGL_lose_context')?.loseContext();
  return context !== null;
}

const FEATURES: Record<string, () => boolean> = {
  wasm: () => typeof WebAssembly === 'object',
  webgl2: hasWebgl2,
  webgpu: () => 'gpu' in navigator,
  gamepad: () => 'getGamepads' in navigator,
  'pointer-lock': () => 'requestPointerLock' in document.body,
  fullscreen: () => document.fullscreenEnabled === true,
  'background-sound': () => true,
};
/** Nobody gives a work a name of the person here, and it hears that there is none. */
const SERVICES = ['saves', 'settings', 'scores', 'achievements', 'person'];

export const missingFor = ({ requires = [] }: Contents, keeps: boolean): string[] =>
  requires.filter((name) =>
    Object.hasOwn(FEATURES, name)
      ? !FEATURES[name]!()
      : !(SERVICES.includes(name) && (keeps || name === 'person'))
  );
