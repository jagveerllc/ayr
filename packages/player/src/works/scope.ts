// The parts of a service worker's global scope that are used here. TypeScript has them only in a library that doesn't go
// together with the one for pages.

export interface Client {
  id: string;
  url: string;
  postMessage(message: unknown, transfer?: Transferable[]): void;
}

interface Lasting extends Event {
  waitUntil(until: Promise<unknown>): void;
}

export interface FetchEvent extends Lasting {
  request: Request;
  respondWith(response: Response | Promise<Response>): void;
}

export interface MessageFrom extends Lasting {
  data: unknown;
  source: Client | null;
  ports: readonly MessagePort[];
}

export interface ServiceScope {
  addEventListener(type: 'install' | 'activate', listen: (event: Lasting) => void): void;
  addEventListener(type: 'fetch', listen: (event: FetchEvent) => void): void;
  addEventListener(type: 'message', listen: (event: MessageFrom) => void): void;
  skipWaiting(): Promise<void>;
  clients: {
    claim(): Promise<void>;
    matchAll(options: {
      includeUncontrolled?: boolean;
      type?: 'window' | 'all';
    }): Promise<Client[]>;
  };
}
