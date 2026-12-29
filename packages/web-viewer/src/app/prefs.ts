// The one thing about the look that is kept: how large the text is. And what
// is being typed, so that a thought survives the page being closed under it.

import type { Change, Store } from "../store/store";

export const SIZES = [0.9, 1, 1.12, 1.25, 1.4, 1.6] as const;

export interface Draft {
  text: string;
  /** Meant for the journal. */
  journal: boolean;
}

interface Kept extends Draft {
  id: string;
}

type Locks = Pick<LockManager, "request">;

const TABLE = "drafts";
const lockOf = (id: string) => `kasten-viewer-draft-${id}`;
/** A page that is just being loaded again may still hold its draft for a moment. */
const SOON = 700;

/**
 * Several tabs may be open, each with a thought of its own, so each keeps its
 * draft in a row of its own and never touches another's. A tab holds a lock on
 * its row for as long as it is open; what a closed tab left behind is taken
 * over by the next one that opens.
 */
export class Prefs {
  private size = 1;
  private readonly id = crypto.randomUUID();
  private draft: Draft = { text: "", journal: false };
  /** The draft differs from its row. */
  private changed = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly store: Store,
    private readonly apply: (size: number) => void,
    private readonly locks: Locks | undefined = typeof navigator === "undefined" ? undefined : navigator.locks,
  ) {}

  async start(): Promise<void> {
    // Held until the tab is gone; the browser then lets go of it.
    this.locks?.request(lockOf(this.id), () => new Promise<void>(() => undefined)).catch(() => undefined);
    const size = await this.store.get<number>("state", "size").catch(() => undefined);
    if (size) this.setSize(size, false);
    const all = await this.takeOver().catch(() => true);
    // Later on, nothing is put among what is being typed by then.
    if (!all) setTimeout(() => void (this.draft.text || this.takeOver().catch(() => undefined)), SOON);
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly getSize = (): number => this.size;

  setSize(size: number, keep = true): void {
    this.size = Math.min(SIZES.at(-1)!, Math.max(SIZES[0], size));
    this.apply(this.size);
    if (keep) void this.store.write([{ table: "state", key: "size", value: this.size }]).catch(() => undefined);
    this.listeners.forEach((listener) => listener());
  }

  getDraft(): Draft {
    return this.draft;
  }

  setDraft(draft: Draft): void {
    this.draft = draft;
    this.changed = true;
    this.timer ??= setTimeout(() => void this.flush(), 150);
  }

  /** Whether anything is typed and not saved, in this tab or another. */
  async anyTyped(): Promise<boolean> {
    if (this.draft.text.trim()) return true;
    return (await this.others().catch(() => [])).some((draft) => draft.text.trim() !== "");
  }

  /** Tells the capture screen that the draft was changed from elsewhere. */
  tell(): void {
    this.listeners.forEach((listener) => listener());
  }

  /** Writes the draft down now: the page may be about to go. False when it could not be kept. */
  async flush(): Promise<boolean> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.changed) return true;
    this.changed = false;
    try {
      await this.store.write([this.row()]);
      return true;
    } catch {
      this.changed = true;
      return false;
    }
  }

  private row(): Change {
    return { table: TABLE, key: this.id, value: this.draft.text ? ({ id: this.id, ...this.draft } satisfies Kept) : undefined };
  }

  private async others(): Promise<Kept[]> {
    return (await this.store.all<Kept>(TABLE)).filter(({ id }) => id !== this.id);
  }

  /** Takes what closed tabs left into this one. False when some of it belongs to a tab that is still open. */
  private async takeOver(): Promise<boolean> {
    let all = true;
    for (const { id } of await this.others()) {
      const take = async (free: unknown): Promise<void> => {
        if (!free) return void (all = false);
        // Another new tab may have been quicker.
        const left = await this.store.get<Kept>(TABLE, id);
        if (!left) return;
        const own = this.draft.text.trimEnd();
        this.draft = own ? { ...this.draft, text: `${own}\n\n${left.text}` } : { text: left.text, journal: left.journal };
        this.tell();
        // Both rows in one go: closed at any moment, the text is in one of them.
        await this.store.write([this.row(), { table: TABLE, key: id, value: undefined }]);
      };
      if (this.locks) await this.locks.request(lockOf(id), { ifAvailable: true }, take);
      else await take(true);
    }
    return all;
  }
}
