// Timing marks for the open, save and palette paths. They cost nothing while
// tracing is off: `mark` returns before it allocates anything. The bench
// harness turns tracing on and reads the marks back with `nextMark`.

export type TraceName =
  | "open:wanted" | "open:read" | "open:read-done" | "open:editor" | "open:parsed"
  | "open:loaded" | "open:ready" | "open:painted"
  | "save:asked" | "save:written" | "palette:key" | "palette:drawn";

interface Waiter {
  name: TraceName;
  path: string | undefined;
  done: (time: number) => void;
}

let on = false;
let waiters: Waiter[] = [];
const listeners = new Set<(name: TraceName, path: string | undefined, time: number) => void>();

/** Calls `fn` for every mark while tracing is on; returns the way to stop. */
export function onMark(fn: (name: TraceName, path: string | undefined, time: number) => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function setTracing(next: boolean): void {
  on = next;
}

export function tracing(): boolean {
  return on;
}

export function mark(name: TraceName, path?: string): void {
  if (!on) return;
  const entry = performance.mark("kasten:" + name, { detail: { path } });
  for (const fn of listeners) fn(name, path, entry.startTime);
  if (waiters.length === 0) return;
  const hit = waiters.filter((w) => w.name === name && (w.path === undefined || w.path === path));
  if (hit.length === 0) return;
  waiters = waiters.filter((w) => !hit.includes(w));
  for (const w of hit) w.done(entry.startTime);
}

/** Marks `open:painted` once the browser has drawn two frames after this call. */
export function painted(path?: string): void {
  if (!on) return;
  requestAnimationFrame(() => requestAnimationFrame(() => mark("open:painted", path)));
}

/** Resolves with the start time of the next mark of this name (and path, if given). */
export function nextMark(name: TraceName, opts: { path?: string; timeoutMs?: number } = {}): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const waiter: Waiter = {
      name,
      path: opts.path,
      done: (time) => {
        clearTimeout(timer);
        resolve(time);
      },
    };
    const timer = setTimeout(() => {
      waiters = waiters.filter((w) => w !== waiter);
      reject(new Error(`No "${name}" mark within ${opts.timeoutMs ?? 10_000} ms`));
    }, opts.timeoutMs ?? 10_000);
    waiters.push(waiter);
  });
}
