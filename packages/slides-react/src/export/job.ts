// What every export that can take a while shares: how far it is, for the person who waits for it, and a way to stop it. An export looks
// at its job between one slide or picture and the next: one that was cancelled ends there, and no file is made.

/** How far an export is. */
export interface Progress {
  /** What is being done, in words for a person: "Drawing the slides". */
  doing: string;
  done: number;
  /** How much of it there is; 0 where it cannot be counted. */
  total: number;
}

export interface ExportJob {
  /** Aborted when the person cancels. */
  signal?: AbortSignal | undefined;
  progress?: ((now: Progress) => void) | undefined;
}

/** How many pictures are worked on at the same time: enough not to wait for each, few enough to leave room for the window. */
const AT_ONCE = 4;

/** Does `work` for each of `items`, a few at a time, and tells how far it is. No more of them are started once the job is cancelled or one has failed. */
export async function eachOf<T>(items: readonly T[], doing: string, work: (item: T) => Promise<void>, { signal, progress }: ExportJob = {}): Promise<void> {
  const total = items.length;
  let next = 0;
  let done = 0;
  const worker = async (): Promise<void> => {
    try {
      while (next < total) {
        signal?.throwIfAborted();
        await work(items[next++] as T);
        progress?.({ doing, done: ++done, total });
      }
    } catch (error) {
      next = total;
      throw error;
    }
  };
  if (total > 0) progress?.({ doing, done, total });
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, total) }, worker));
  signal?.throwIfAborted();
}

/** The most a file may hold, in bytes. It is put together in memory, and the app keeps no larger one in Downloads. */
export const MOST_BYTES = 512 * 1024 * 1024;

/**
 * Counts what goes into a file, and stops the export with `words` as soon as that is more than a file may hold: before the memory is
 * full, and before a person has waited for a file that cannot be kept.
 */
export function roomFor(words: string, most: number = MOST_BYTES): (bytes: number) => void {
  let held = 0;
  return (bytes) => {
    held += bytes;
    if (held > most) throw new Error(words);
  };
}

/** A moment for the window to draw what it was just told, before work that holds it. A window that is not shown draws nothing, so it is not waited for long. */
export function drawn(): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, 100);
    if (typeof requestAnimationFrame !== "function") return;
    requestAnimationFrame(() => {
      clearTimeout(timer);
      setTimeout(resolve, 0);
    });
  });
}
