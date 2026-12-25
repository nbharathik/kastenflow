// The exports asked of the editor (a picture, a PNG, its own copy of the
// source), one at a time: each is asked with a number, and its answer goes to
// the one who asked. An answer that comes after it was given up on is dropped,
// so it is never taken for the next one, whose picture would then be of the
// diagram as it was.

import type { EditorAction, EditorEvent } from "./protocol";

/** What an export answered. */
export interface Exported {
  data: string;
  xml: string | null;
}

type Answer = Extract<EditorEvent, { event: "export" }>;

interface Waiting {
  id: number;
  format: string;
  take(answer: Exported | null): void;
}

/** The kind a format is of: a picture with the diagram inside it is still an SVG, and an editor may call it either. */
const kindOf = (format: string) => format.replace(/^xml(?=svg|png)/, "");

export class ExportQueue {
  private chain: Promise<unknown> = Promise.resolve();
  private waiting: Waiting | null = null;
  private last = 0;

  constructor(private readonly post: (action: EditorAction) => void) {}

  /** Asks for an export and waits for its answer; null when none comes in time. */
  ask(action: EditorAction, waitMs: number): Promise<Exported | null> {
    const run = () =>
      new Promise<Exported | null>((resolve) => {
        const id = ++this.last;
        const settle = (answer: Exported | null) => {
          clearTimeout(timer);
          this.waiting = null;
          resolve(answer);
        };
        const timer = setTimeout(() => settle(null), waitMs);
        this.waiting = { id, format: action.action === "export" ? action.format : "", take: settle };
        this.post(action.action === "export" ? { ...action, asked: id } : action);
      });
    const next = this.chain.then(run, run);
    // The chain only keeps order; each export's own failure is reported by it.
    this.chain = next.catch(() => {});
    return next;
  }

  /** An export the editor answered. One that does not say which it answers is taken when it is of the kind that was asked for. */
  answer(event: Answer): void {
    const { waiting } = this;
    if (!waiting) return;
    const mine = event.asked === undefined ? event.format === "" || kindOf(event.format) === kindOf(waiting.format) : event.asked === waiting.id;
    if (mine) waiting.take({ data: event.data ?? "", xml: event.xml });
  }

  /** Nobody is there to answer any more. */
  stop(): void {
    this.waiting?.take(null);
  }
}
