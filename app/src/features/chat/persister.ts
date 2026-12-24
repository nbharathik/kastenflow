// When a thread's copy is written. A change marks the thread; the copy is
// written once the changes pause for `delay`, but no later than `maxWait`
// after the first, and never two writes of one thread at once. A write that
// fails (a full disk) is tried again on its own, waiting longer each time, and
// whoever asked is told how it stands: nothing is given up quietly.

interface Due {
  first: number;
  last: number;
  /** After a write that failed: not before this. A new change, or being asked, does not wait for it. */
  after?: number;
}

/** How long after a failed write the next is tried: doubled each time, up to the longest. */
const AGAIN_MS = 5_000;
const LONGEST_MS = 60_000;

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export class Persister {
  private dirty = new Map<string, Due>();
  /** The writes under way, by thread; each says whether it went well. */
  private busy = new Map<string, Promise<boolean>>();
  /** How many writes in a row have failed, by thread. */
  private failed = new Map<string, number>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private dead = false;

  constructor(
    private write: (id: string) => Promise<void>,
    private options: { delay: number; maxWait: number } = { delay: 1500, maxWait: 10_000 },
    /** Told why a write failed, each time, and null once one goes well again. */
    private told: (id: string, problem: string | null) => void = () => {},
  ) {}

  mark(id: string): void {
    if (this.dead) return;
    const now = Date.now();
    this.dirty.set(id, { first: this.dirty.get(id)?.first ?? now, last: now });
    this.arm();
  }

  /** Writes what is marked now, one thread or all, and waits for the writes under way. */
  async flush(id?: string): Promise<void> {
    const ids = id === undefined ? [...new Set([...this.dirty.keys(), ...this.busy.keys()])] : [id];
    await Promise.all(
      ids.map(async (one) => {
        // A write under way is waited for; what changed meanwhile is written after it.
        for (let round = 0; round < 3; round++) {
          await this.busy.get(one);
          if (!this.dirty.has(one)) return;
          // One that fails is tried again later, not at once.
          if (!(await this.run(one))) return;
        }
      }),
    );
  }

  dispose(): void {
    this.dead = true;
    this.dirty.clear();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private due = (entry: Due) => entry.after ?? Math.min(entry.last + this.options.delay, entry.first + this.options.maxWait);

  private arm(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    // A thread being written is looked at again when its write ends.
    const waiting = [...this.dirty].filter(([id]) => !this.busy.has(id)).map(([, entry]) => entry);
    // Nothing waits, or the one that does is being written: its write ends with a look at it again.
    if (this.dead || waiting.length === 0) return;
    const next = Math.min(...waiting.map(this.due));
    this.timer = setTimeout(() => {
      this.timer = null;
      const now = Date.now();
      for (const [id, entry] of [...this.dirty]) if (this.due(entry) <= now && !this.busy.has(id)) void this.run(id);
      this.arm();
    }, Math.max(0, next - Date.now()));
  }

  /** Writes one thread; whether it went well. */
  private run(id: string): Promise<boolean> {
    if (this.dead || this.busy.has(id) || !this.dirty.delete(id)) return Promise.resolve(false);
    const going = Promise.resolve()
      .then(() => this.write(id))
      .then(
        () => this.ended(id, null),
        (err: unknown) => this.ended(id, message(err)),
      );
    this.busy.set(id, going);
    return going;
  }

  private ended(id: string, problem: string | null): boolean {
    this.busy.delete(id);
    if (this.dead) return problem === null;
    if (problem === null) {
      if (this.failed.delete(id)) this.told(id, null);
    } else {
      const before = this.failed.get(id) ?? 0;
      this.failed.set(id, before + 1);
      const now = Date.now();
      // What changed during the write is newer, and goes at its own time.
      if (!this.dirty.has(id)) this.dirty.set(id, { first: now, last: now, after: now + Math.min(LONGEST_MS, AGAIN_MS * 2 ** before) });
      this.told(id, problem);
    }
    // What changed during the write goes next.
    this.arm();
    return problem === null;
  }
}
