// Calls from the page to its reader, which is a worker, and what the reader tells on its own.

type Job = (...given: never[]) => unknown;
export type Jobs = Record<string, Job>;

interface Call {
  call: number;
  name: string;
  given: unknown[];
}
type Done = { done: number; value?: unknown; error?: { message: string; more: object } };
type Told = { told: string; about: unknown };

/** The worker's side: answers calls with these jobs, and gives a way to tell something. */
export function answerCalls(jobs: Jobs): (told: string, about?: unknown) => void {
  addEventListener('message', async ({ data }) => {
    const { call, name, given } = data as Call;
    const say = (message: Done) => postMessage(message);
    try {
      say({
        done: call,
        value: await (jobs[name] as (...given: unknown[]) => unknown)(...given),
      });
    } catch (error) {
      const { message, ...more } = error as Error;
      say({ done: call, error: { message, more: JSON.parse(JSON.stringify(more)) } });
    }
  });
  return (told, about) => postMessage({ told, about } satisfies Told);
}

export type Called<T extends Jobs> = {
  [Name in keyof T]: (...given: Parameters<T[Name]>) => Promise<Awaited<ReturnType<T[Name]>>>;
};

/** The page's side. */
export function callWorker<T extends Jobs>(
  worker: Worker,
  hear: (told: string, about: unknown) => void
): Called<T> {
  const open = new Map<number, { good(value: unknown): void; bad(error: unknown): void }>();
  let last = 0;
  worker.addEventListener('message', ({ data }) => {
    if ('told' in data) return hear((data as Told).told, (data as Told).about);
    const { done, value, error } = data as Done;
    const { good, bad } = open.get(done)!;
    open.delete(done);
    if (error) bad(Object.assign(new Error(error.message), error.more));
    else good(value);
  });
  return new Proxy({} as Called<T>, {
    get:
      (_, name: string) =>
      (...given: unknown[]) =>
        new Promise((good, bad) => {
          open.set(++last, { good, bad });
          const ports = given.filter((one) => one instanceof MessagePort);
          worker.postMessage({ call: last, name, given } satisfies Call, ports);
        }),
  });
}
