// Accepting an assistant's work: the person looks at it and the badge comes off. One engine operation, so one step of undo.

import { markedAmong, pendingIn } from "../agent/marks.ts";
import { type Operation, applyAll, opsToKeep, waitingOn, waitingUnmarked } from "../animation/replace/decide.ts";
import type { EditorSession } from "./session.ts";

export class MarkCommands {
  constructor(private readonly s: EditorSession) {}

  /** How many elements of the deck an assistant made or changed that nobody has accepted, the animations that wait beside their originals among them. */
  get pending(): number {
    return pendingIn(this.s.state.deck) + waitingUnmarked(this.s.state.deck);
  }

  /** The marked elements among the selected ones. */
  get selected(): string[] {
    return markedAmong(this.s.slide, this.s.state.selection);
  }

  /** Accepts the marked elements among `ids` (the selected ones by default) of the slide shown. Answers how many were accepted. */
  accept(ids: readonly string[] = this.s.state.selection): number {
    const slide = this.s.slide;
    const waiting = waitingOn(slide, ids);
    if (waiting.length > 0) return this.keep(opsToKeep(slide, waiting), waiting.length, markedAmong(slide, ids).filter((id) => !waiting.includes(id)));
    const marked = markedAmong(slide, ids);
    if (marked.length === 0) return 0;
    return this.s.run(() => this.s.core.apply("accept_marks", { slide: slide.id, ids: marked }))?.output.count ?? 0;
  }

  /** Accepts everything in the deck. */
  acceptAll(): number {
    const { pending } = this;
    if (pending === 0) return 0;
    const operations = this.s.state.deck.slides.flatMap((slide) => opsToKeep(slide, waitingOn(slide)));
    if (operations.length > 0) return applyAll(this.s, [...operations, ["accept_marks", {}]]) ? pending : 0;
    return this.s.run(() => this.s.core.apply("accept_marks", {}))?.output.count ?? 0;
  }

  /** Accepting an animation that waits is keeping it: its originals go, and other marked elements are accepted in the same step. */
  private keep(operations: Operation[], waiting: number, marked: string[]): number {
    const slide = this.s.slide.id;
    const gone = new Set(operations.flatMap(([op, input]) => (op === "delete_elements" ? (input as { ids: string[] }).ids : [])));
    const left = marked.filter((id) => !gone.has(id));
    const accepting: Operation[] = left.length > 0 ? [["accept_marks", { slide, ids: left }]] : [];
    return applyAll(this.s, [...operations, ...accepting]) ? waiting + left.length : 0;
  }
}
