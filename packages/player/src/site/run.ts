// Starts a work at an address of its own, and ends it. A page of the player does this once: the next work gets a new page,
// because Safari gives back the memory of a work only then, and because the policy of a page can only become narrower.
import { type Heard, Host, type HostOptions } from '../messages/index.js';
import { ALLOW, SANDBOX, entryAddress } from '../serving.js';
import type { Called } from './calls.js';
import type { Records } from './kept.js';
import type { Opened, ReaderJobs } from './reader.js';
import { takeSlot } from './slots.js';

declare const VERSION: string;

export interface RunOptions extends Pick<
  HostOptions,
  'language' | 'services' | 'sound' | 'reducedMotion'
> {
  work: Opened;
  reader: Called<ReaderJobs>;
  records: Records | null;
  preview: string | null;
  chapter: string | null;
  /** Where the frame goes. */
  place: HTMLElement;
  on: Heard;
}

export interface Running {
  host: Host;
  frame: HTMLIFrameElement;
  /** Lets the work save, and takes it away. */
  end(): Promise<void>;
}

export async function run({
  work,
  reader,
  records,
  place,
  ...options
}: RunOptions): Promise<Running> {
  const { contents, fingerprint } = work;
  const { preview, chapter } = options;
  const key = preview ? `${fingerprint} ${preview}` : fingerprint;
  await reader.give(preview);
  const slot = await takeSlot(key, records, (port) => void reader.line(port));

  // Nothing but this address gets into the frame (SEC-3). The policy of the page has all slots.
  const policy = document.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = `frame-src ${slot.origin}`;
  document.head.append(policy);

  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', SANDBOX);
  frame.allow = ALLOW;
  frame.allowFullscreen = true;
  frame.title = contents.title;
  frame.lang = contents.language;
  place.prepend(frame);
  const host = new Host({
    ...options,
    frame,
    origin: slot.origin,
    player: { name: 'Ayrport Player', version: VERSION },
    lists: contents,
  });
  // Keys go to the work at once. In its own event, a busy Chromium has sent them nowhere.
  frame.addEventListener('load', () => setTimeout(() => frame.focus()));
  const entry =
    contents.previews?.find(({ id }) => id === preview)?.entry ??
    contents.chapters?.find(({ id }) => id === chapter)?.entry ??
    contents.entry;
  frame.src = entryAddress(slot.origin, entry);
  return {
    host,
    frame,
    async end() {
      await host.close();
      frame.remove();
      await slot.release();
    },
  };
}
