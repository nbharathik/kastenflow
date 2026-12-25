// The words on one board that are not in its file: what is typed in a field
// that is still open, and what a change the core refused said. A refused change
// takes the board back to what the file says, so without this the words would be
// gone from the screen as well.

import type { BoardChange } from "../../../../lib/vault/types";

/** A field being written in (a sticky, a section's name, a connection's label). */
export interface OpenField {
  /** Puts what is typed so far on the board, if anything was typed since it last did; the field stays open. */
  write(): void;
  /** Whether something was typed since. */
  waiting(): boolean;
  text(): string;
}

/** What a person typed in a change; nothing in most of them. */
function wordsOf(change: BoardChange): string {
  if (change.kind === "text" || change.kind === "sticky" || change.kind === "shape") return change.text;
  return change.kind === "edge" || change.kind === "connect" ? (change.label ?? "") : "";
}

export class BoardWords {
  private readonly fields = new Set<OpenField>();
  /** The refused changes that had words, the latest for each thing on the board. */
  private left = new Map<string, BoardChange>();
  private made = 0;

  /** A field was opened; returns how to say it is closed. */
  open(field: OpenField): () => void {
    this.fields.add(field);
    return () => void this.fields.delete(field);
  }

  write(): void {
    for (const field of [...this.fields]) field.write();
  }

  /** A batch was refused: its words are kept. Answers whether it had any. */
  keep(changes: readonly BoardChange[]): boolean {
    const worded = changes.filter((change) => wordsOf(change).trim() !== "");
    for (const change of worded) this.left.set(this.key(change), change);
    return worded.length > 0;
  }

  /** A batch is in the file: what was kept for the same things is out of date. */
  landed(changes: readonly BoardChange[]): void {
    for (const change of changes) if ("id" in change) this.left.delete(change.id);
  }

  /** The kept changes, to send again: they are kept no longer. */
  take(): BoardChange[] {
    const again = [...this.left.values()];
    this.left = new Map();
    return again;
  }

  /** Whether there are words that are not in the file. */
  get any(): boolean {
    return this.left.size > 0 || [...this.fields].some((field) => field.waiting());
  }

  /** Those words, to keep somewhere else. */
  text(): string {
    return [...[...this.left.values()].map(wordsOf), ...[...this.fields].filter((field) => field.waiting()).map((field) => field.text())].join("\n\n");
  }

  private key(change: BoardChange): string {
    return "id" in change ? change.id : `new ${++this.made}`;
  }
}
