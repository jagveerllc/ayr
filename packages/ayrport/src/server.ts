// What `ayrport publish` says to a server that takes .ayr files: Ayrport's, or one that answers in the same way.
import { createHash } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import type { Source } from '@jagveerllc/ayrport-file';

const TYPE = 'application/vnd.ayrport.ayr+zip';
/** What the server takes in one piece. A proxy in front of it may take no more, and a lost piece is sent again alone. */
const PART = 8 * 2 ** 20;
/** The server is busy, or something between here and there is. */
const BUSY = [429, 500, 502, 503, 504];

/** The server understood, and won't. */
export class NotTaken extends Error {
  constructor(
    message: string,
    readonly code?: string
  ) {
    super(message);
  }
}

/** A file on its way to become a version. */
interface Upload {
  id: string;
  status: 'Pending' | 'Processing' | 'Ready' | 'Failed';
  workId: string;
  releaseId: string;
  errorCode?: string | null;
  detail?: string | null;
}

export interface Title {
  id: string;
  audience: 'Private' | 'People' | 'Team' | 'Unlisted' | 'Public';
  isPublished: boolean;
  activeReleaseId: string | null;
  /** The server refuses a change of a title that somebody else changed since. */
  stateToken: string;
}

export class Server {
  #workspace = '';
  /** The key, once it is clear that this is the kind of server that it is for. */
  #key: string | null = null;
  /** After this moment, nothing is waited for. */
  #end = Infinity;

  /** @param tell gets a sentence when something takes longer. */
  constructor(
    readonly address: string,
    private readonly key: string,
    private readonly tell: (text: string) => void
  ) {}

  /** Asks whether files go here, and which workspace the key is for. */
  async greet(seconds: number): Promise<void> {
    this.#end = Date.now() + seconds * 1000;
    const about = await this.#ask<{ version?: unknown; file?: unknown }>(
      'GET',
      '/api/artifacts/v1'
    ).catch((error) => {
      if (error instanceof NotTaken) return null;
      throw error;
    });
    if (about?.version !== 1 || about.file !== TYPE)
      throw new Error(
        `${this.address} doesn't take .ayr files. Is it the address of the app itself?`
      );
    this.#key = this.key;
    const { workspaceId } = await this.#ask<{ workspaceId: string }>(
      'GET',
      '/api/api-keys/current'
    );
    this.#workspace = `/api/workspaces/${encodeURIComponent(workspaceId)}`;
  }

  /** Sends a file, and waits until it is a version of a title. The same file again is the same version. */
  async send(file: Source, seconds: number): Promise<{ title: string; version: string }> {
    this.#end = Date.now() + seconds * 1000;
    let upload = await this.#upload(file);
    for (let wait = 1000; upload.status !== 'Ready'; wait = Math.min(wait * 1.5, 10_000)) {
      if (upload.status === 'Failed')
        throw new NotTaken(upload.detail ?? 'It was refused.', upload.errorCode ?? undefined);
      await this.#pause(wait, 'The server is still checking the file.');
      upload = await this.#ask('GET', `${this.#workspace}/uploads/${upload.id}`);
    }
    return { title: upload.workId, version: upload.releaseId };
  }

  async #upload(file: Source): Promise<Upload> {
    if (file.size <= PART)
      return this.#ask('POST', `${this.#workspace}/uploads`, await file.read(0, file.size), TYPE);
    const [partIds, whole] = [[] as string[], createHash('sha256')];
    for (let at = 0; at < file.size; at += PART) {
      const bytes = await file.read(at, Math.min(at + PART, file.size));
      whole.update(bytes);
      const type = 'application/octet-stream';
      const part = `${this.#workspace}/upload-parts`;
      partIds.push((await this.#ask<{ partId: string }>('POST', part, bytes, type)).partId);
    }
    return this.#ask('POST', `${this.#workspace}/upload-parts/complete`, {
      partIds,
      sha256: whole.digest('hex'),
    });
  }

  title(id: string): Promise<Title> {
    return this.#ask('GET', this.#title(id));
  }

  /** The number of a version, or null when it isn't there any more. */
  async numberOf(title: string, version: string): Promise<string | null> {
    const all = await this.#ask<{ id: string; version: string }[]>(
      'GET',
      `${this.#title(title)}/releases`
    );
    return all.find(({ id }) => id === version)?.version ?? null;
  }

  /** Changes a title. When somebody else did at the same moment, it looks again whether there is still something to do. */
  async change(
    id: string,
    path: '' | '/active-release' | '/publication',
    needed: (title: Title) => object | null
  ): Promise<void> {
    for (let left = 3; ; left--) {
      const title = await this.title(id);
      const change = needed(title);
      if (!change) return;
      try {
        const { stateToken } = title;
        await this.#ask('PUT', this.#title(id) + path, { ...change, stateToken });
        return;
      } catch (error) {
        if (!left || !(error instanceof NotTaken) || error.code !== 'work-conflict') throw error;
      }
    }
  }

  #title = (id: string) => `${this.#workspace}/works/${encodeURIComponent(id)}`;

  /** Asks until there is an answer. Everything here can be asked twice. */
  async #ask<T>(
    method: string,
    path: string,
    body?: Uint8Array | object,
    type?: string
  ): Promise<T> {
    for (let [tried, wait] = [1, 1000]; ; tried++, wait *= 2) {
      const answer = await fetch(this.address + path, {
        method,
        headers: {
          Accept: 'application/json',
          ...(this.#key && { Authorization: `Bearer ${this.#key}` }),
          ...(body && { 'Content-Type': type ?? 'application/json' }),
        },
        body: type ? (body as Uint8Array<ArrayBuffer>) : body && JSON.stringify(body),
        // It would take the key to another address.
        redirect: 'error',
        signal: AbortSignal.timeout(Math.max(1, Math.min(this.#end - Date.now(), 300_000))),
      }).then(
        async (response) => ({
          status: response.status,
          later: Number(response.headers.get('retry-after')) * 1000,
          said: await response.json().catch(() => null),
        }),
        (error: Error) => ({ status: 0, later: 0, said: { detail: String(error.cause ?? error) } })
      );
      const { status, later, said } = answer;
      if (status >= 200 && status < 300) return said as T;
      if (status === 401)
        throw new Error(
          "The server doesn't know this key. It ended, was revoked, or a part of it is missing."
        );
      const why = typeof said?.detail === 'string' ? said.detail : `The server answered ${status}.`;
      const again = !status || BUSY.includes(status) || said?.code === 'upload-in-progress';
      if (!again) throw new NotTaken(why, said?.code);
      // One that asks for patience gets it. Else a few times are enough to know.
      if (status !== 429 && tried === 5)
        throw new Error(`${this.address} doesn't answer as it should. ${why}`);
      await this.#pause(later > 0 ? later : wait, why);
    }
  }

  async #pause(milliseconds: number, why: string): Promise<void> {
    if (Date.now() + milliseconds > this.#end) throw new Error(`It takes too long. ${why}`);
    if (milliseconds > 5000)
      this.tell(`${why} Trying again in ${Math.ceil(milliseconds / 1000)} s.`);
    await pause(milliseconds);
  }
}
