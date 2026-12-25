// What lies over the slide in the show's own window: every slide to pick one from, the line for a question, the notes (where there is no
// window for them), the part of the slide that is shown larger, and the last screen of the talk. The show's keys work it, and so does what
// the presenter's window says.

import type { ChromeExtras } from "./runtime/chrome.js";
import type { LaserAt } from "./ink/model.ts";
import { FIRST_PLACE } from "./magnify.ts";
import type { KeyAction, Figure } from "./runtime/keys.js";

export interface OverSnapshot {
  open: "slides" | "question" | null;
  /** The notes are over the foot of the slide. */
  notes: boolean;
  /** The place the slide is shown larger round, or null. */
  larger: LaserAt | null;
  /** The talk is over: "End of show" is on the screen. */
  ended: boolean;
}

export interface OverLink {
  /** Told to the presenter's window. */
  magnify(at: LaserAt | null): void;
  ended(on: boolean): void;
  /** Has the presenter's window open its line for a question; false when there is none. */
  askThere(): boolean;
}

/** The keys that leave the last screen of the talk for a slide of it. */
const BACK_IN: ReadonlySet<string> = new Set(["back", "up", "first", "last", "go", "overview"]);
/** The ones that do nothing there: a press too many on a clicker is not to end the show. */
const HELD: ReadonlySet<string> = new Set(["next", "down", "black", "white", "magnify"]);

export class OverStore {
  private current: OverSnapshot = { open: null, notes: false, larger: null, ended: false };
  private readonly listeners = new Set<() => void>();
  /** Where the pointer was last on the slide. */
  private place: LaserAt | null = null;

  constructor(private readonly link: OverLink) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  getSnapshot = (): OverSnapshot => this.current;

  private change(part: Partial<OverSnapshot>): void {
    this.current = { ...this.current, ...part };
    for (const listener of [...this.listeners]) listener();
  }

  toggle(what: "slides" | "question"): void {
    if (what === "question" && this.current.open === null && this.link.askThere()) return;
    this.change({ open: this.current.open === what ? null : what });
  }

  close = (): void => {
    if (this.current.open !== null) this.change({ open: null });
  };

  toggleNotes = (): void => this.change({ notes: !this.current.notes });

  pointAt(at: LaserAt): void {
    this.place = at;
  }

  /** Shows a part of the slide larger, or all of it again. `remote` when the other window said so. */
  setLarger(at: LaserAt | null, remote = false): void {
    if (at === null && this.current.larger === null) return;
    this.change({ larger: at });
    if (!remote) this.link.magnify(at);
  }

  toggleLarger(slide: string | null): void {
    if (this.current.larger !== null || slide === null) this.setLarger(null);
    else this.setLarger(this.place?.slide === slide ? this.place : { slide, ...FIRST_PLACE });
  }

  /** The slide on the screen changed: what was larger is whole again, in both windows (each does it for itself), and the talk goes on. */
  onSlide(): void {
    if (this.current.larger !== null || this.current.ended) this.change({ larger: null, ended: false });
  }

  setEnded(on: boolean): void {
    if (on === this.current.ended) return;
    this.change({ ended: on, ...(on ? { open: null, larger: null } : {}) });
    this.link.ended(on);
  }

  /** A key while the last screen is up. True when that was all it was for. */
  takes(action: KeyAction | Figure): boolean {
    if (!this.current.ended) return false;
    if (HELD.has(action)) return true;
    if (!BACK_IN.has(action)) return false;
    this.setEnded(false);
    // Back shows the last slide again, as it was left.
    return action === "back" || action === "up";
  }

  escape(): boolean {
    if (this.current.open !== null) this.close();
    else if (this.current.larger !== null) this.setLarger(null);
    else if (this.current.notes) this.toggleNotes();
    else return false;
    return true;
  }
}

/** What the show's keys and toolbar are given for it. `slide` is the one on the screen. */
export function overExtras(over: OverStore, slide: () => string | null, withNotes: boolean): ChromeExtras {
  const larger = (): void => over.toggleLarger(slide());
  return {
    keys: {
      overview: () => over.toggle("slides"),
      question: () => over.toggle("question"),
      magnify: larger,
      notes: over.toggleNotes,
    },
    tools: [["magnify", "+", "Show a part larger", "Z", larger], ...(withNotes ? ([["notes", "¶", "Notes", "M", over.toggleNotes]] as const) : [])],
    escape: () => over.escape(),
    takes: (action) => over.takes(action),
  };
}

/** Two sets of tools as one: Esc is asked of the first before the second. */
export function bothExtras(first: ChromeExtras, second: ChromeExtras): ChromeExtras {
  return {
    keys: { ...first.keys, ...second.keys },
    tools: [...(first.tools ?? []), ...(second.tools ?? [])],
    escape: () => Boolean(first.escape?.() || second.escape?.()),
    takes: (action) => Boolean(first.takes?.(action) || second.takes?.(action)),
  };
}
