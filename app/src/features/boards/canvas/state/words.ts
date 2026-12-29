// The words on one board that are not in its file: what is typed in a field
// that is still open, and what a change the core refused said. A refused change
// takes the board back to what the file says, so these are shown over that until
// they are in it: what is written or moved next goes on from them. They are kept
// on this computer too (page/unsaved.ts), as a page's are, in case the app ends.

import type { BoardChange } from "../../../../lib/vault/types";
import { keepUnsaved, keepWords, writeUnsavedNow } from "../../../workspace/page/unsaved";
import { applyChange, type BoardDoc } from "../model/apply";

/** A field being written in (a sticky, a section's name, a connection's label). */
export interface OpenField {
  /** Puts what is typed so far on the board, if anything was typed since it last did; the field stays open. */
  write(): void;
  /** Whether something was typed since. */
  waiting(): boolean;
  text(): string;
}

/** How long after a key in an open field what it holds is kept on this computer. */
const KEEP_AFTER_MS = 500;
/** Starts the name of a thing that the file did not take yet, so that it has none there. */
const NEW = "unsaved:";

/** What a person typed in a change; nothing in most of them. */
export function wordsOf(change: BoardChange): string {
  if (change.kind === "text" || change.kind === "sticky" || change.kind === "shape") return change.text;
  if (change.kind === "link") return change.url;
  if (change.kind === "restore") return change.nodes.flatMap((node) => [node.text, node.label, node.url].filter((words) => typeof words === "string" && words !== "")).join("\n\n");
  return change.kind === "edge" || change.kind === "connect" ? (change.label ?? "") : "";
}

/** Whether a refused change is kept to be tried again: what has words, and what a person drew, linked or pasted. */
const worth = (change: BoardChange): boolean => wordsOf(change).trim() !== "" || change.kind === "draw" || change.kind === "link" || change.kind === "restore";

/** Whether a change writes the words of the thing it names. */
const writes = (change: BoardChange): boolean => change.kind === "text" || (change.kind === "edge" && change.label !== undefined);

/** A thing that is still to be made, made as `change` has it: with its new words, or in its new place. */
function withChange(made: BoardChange, change: BoardChange): BoardChange {
  if (made.kind === "connect") return change.kind === "edge" && change.label !== undefined ? { ...made, label: change.label } : made;
  if (made.kind !== "sticky" && made.kind !== "shape" && made.kind !== "draw" && made.kind !== "link") return made;
  if (change.kind === "text") return made.kind === "link" ? { ...made, url: change.text } : made.kind === "draw" ? made : { ...made, text: change.text };
  if (change.kind !== "place") return made;
  const size = (made.kind === "shape" || made.kind === "draw") && change.width !== undefined && change.height !== undefined ? { width: change.width, height: change.height } : {};
  return { ...made, x: change.x, y: change.y, ...size } as BoardChange;
}

export class BoardWords {
  private readonly fields = new Set<OpenField>();
  /** The refused changes that had words, the latest for each thing on the board. */
  private left = new Map<string, BoardChange>();
  private made = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Whether words of this board are on this computer. */
  private stored = false;

  /** `changed` is told when what is not in the file is another. */
  constructor(
    private path: string,
    private readonly title: () => string,
    private readonly changed: () => void = () => {},
  ) {}

  /** A field was opened; returns how to say it is closed. */
  open(field: OpenField): () => void {
    this.fields.add(field);
    return () => {
      this.fields.delete(field);
      this.changed();
    };
  }

  /** Something was typed in an open field. */
  typed(): void {
    this.timer ??= setTimeout(() => this.store(), KEEP_AFTER_MS);
    this.changed();
  }

  write(): void {
    for (const field of [...this.fields]) field.write();
  }

  /** A batch was refused: its words, and what was drawn or pasted, are kept. Answers whether there was any. */
  keep(changes: readonly BoardChange[]): boolean {
    const worded = changes.filter(worth);
    for (const change of worded) this.left.set(this.key(change), change);
    if (worded.length > 0) {
      this.store();
      writeUnsavedNow();
      this.changed();
    }
    return worded.length > 0;
  }

  /** A batch is in the file: what was kept of the words it wrote, or of what it took away, is out of date. */
  landed(changes: readonly BoardChange[]): void {
    for (const change of changes) {
      if (writes(change)) this.left.delete((change as { id: string }).id);
      else if (change.kind === "remove" || change.kind === "unlink") for (const id of change.ids) this.left.delete(id);
    }
    // At once: words that are in the file are not offered again at the next start.
    if (this.stored) this.store();
    this.changed();
  }

  /** The kept changes, to send again: they are kept no longer. */
  take(): BoardChange[] {
    const again = [...this.left.values()];
    this.left = new Map();
    return again;
  }

  /** What is left of `changes` after those to a thing that the file does not have yet went into what is kept of it. */
  absorb(changes: readonly BoardChange[]): BoardChange[] {
    return changes.flatMap((change): BoardChange[] => {
      if ("ids" in change) {
        const ids = change.ids.filter((id) => !id.startsWith(NEW));
        if (ids.length === change.ids.length) return [change];
        if (change.kind === "remove" || change.kind === "unlink") for (const id of change.ids) if (id.startsWith(NEW)) this.left.delete(id);
        return ids.length > 0 ? [{ ...change, ids }] : [];
      }
      if (!("id" in change) || !change.id.startsWith(NEW)) return [change];
      const kept = this.left.get(change.id);
      if (kept) this.left.set(change.id, withChange(kept, change));
      return [];
    });
  }

  /** The board with the kept words on it. */
  over(doc: BoardDoc): BoardDoc {
    let shown = doc;
    for (const [id, change] of this.left) shown = applyChange(shown, change, id);
    return shown;
  }

  /** The things on the board whose words are not in the file. */
  get ids(): ReadonlySet<string> {
    return new Set(this.left.keys());
  }

  /** Whether words were refused, and are not in the file yet. */
  get refused(): boolean {
    return this.left.size > 0;
  }

  /** Whether something is typed in an open field and not on the board yet. */
  get typing(): boolean {
    return [...this.fields].some((field) => field.waiting());
  }

  /** Whether there are words that are not in the file. */
  get any(): boolean {
    return this.refused || this.typing;
  }

  /** Those words, to keep somewhere else. */
  text(): string {
    return [...[...this.left.values()].map(wordsOf).filter(Boolean), ...[...this.fields].filter((field) => field.waiting()).map((field) => field.text())].join("\n\n");
  }

  /** Has on this computer what is not in the file, and nothing once all of it is. */
  store(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const body = this.text();
    if (body.trim() !== "") keepWords(this.path, { body, base: "", id: null, title: this.title(), words: true, at: Date.now() });
    else if (this.stored) keepUnsaved(this.path, null);
    this.stored = body.trim() !== "";
  }

  /** The board has another path: what is kept for it on this computer goes there. */
  moveTo(path: string): void {
    if (this.stored) keepUnsaved(this.path, null);
    this.stored = false;
    this.path = path;
    if (this.any) this.store();
  }

  private key(change: BoardChange): string {
    return "id" in change ? change.id : `${NEW}${++this.made}`;
  }
}
