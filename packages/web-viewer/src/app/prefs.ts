// The one thing about the look that is kept: how large the text is. And what
// is being typed, so that a thought survives the page being closed under it.

import type { Store } from "../store/store";

export const SIZES = [0.9, 1, 1.12, 1.25, 1.4, 1.6] as const;

export interface Draft {
  text: string;
  /** Meant for the journal. */
  journal: boolean;
}

export class Prefs {
  private size = 1;
  private draft: Draft = { text: "", journal: false };
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly store: Store,
    private readonly apply: (size: number) => void,
  ) {}

  async start(): Promise<void> {
    const [size, draft] = await Promise.all([this.store.get<number>("state", "size"), this.store.get<Draft>("state", "draft")]).catch(() => [undefined, undefined]);
    if (size) this.setSize(size, false);
    if (draft) this.draft = draft;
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
    this.timer ??= setTimeout(() => this.flush(), 150);
  }

  /** Tells the capture screen that the draft was changed from elsewhere. */
  tell(): void {
    this.listeners.forEach((listener) => listener());
  }

  /** Writes the draft down now: the page may be about to go. */
  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    void this.store.write([{ table: "state", key: "draft", value: this.draft.text ? this.draft : undefined }]).catch(() => undefined);
  }
}
