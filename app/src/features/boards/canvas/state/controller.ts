// One open board: its view store, the queue that saves its batches and the
// undo history. Every change to the board goes through `commit`, one batch
// per gesture; a refused batch shows its message and the board is read
// again from disk.

import type { BoardChange, NoteFile, NoteMeta, VaultClient } from "../../../../lib/vault/types";
import type { NoticeHow } from "../../../workspace/notices";
import type { SaveState } from "../../../workspace/page/page-session";
import type { Draft, OpenHow } from "../../../workspace/store";
import type { BoardDoc } from "../model/apply";
import { rectOf, shownRect } from "../model/geometry";
import { leftAlone } from "../model/still-mine";
import { forgetPreview } from "../nodes/nested-preview";
import type { CommitOptions, Stepped } from "./history";
import { BoardHistory } from "./history";
import { BoardQueue, Dropped, type Applied } from "./queue";
import { createBoardStore, showDoc, startDrag, type BoardStore, type Drag } from "./store";
import { BoardWords, wordsOf } from "./words";

/** What a board needs from the rest of the app. */
export interface BoardDeps {
  client: Pick<VaultClient, "board" | "boardApply" | "createBoard" | "saveAsset" | "importSource" | "importDiagram">;
  notes(): readonly NoteMeta[];
  toast(text: string, how?: NoticeHow): void;
  open(path: string, how: OpenHow): void;
  /** A new note, not opened. */
  create(draft: Draft): Promise<NoteFile | null>;
  /** Moves a note to the trash (with the app's own undo toast). */
  trash(path: string): Promise<void>;
  /** Goes to another board in this tab (a nested one, or back up). */
  enter(path: string): void;
  /** What a person calls this board. */
  title(): string;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export class BoardController {
  readonly store: BoardStore;
  readonly queue: BoardQueue;
  readonly history: BoardHistory;
  /** What is typed on the board and not in its file. */
  readonly words: BoardWords;
  /** Hears when how the board's saves stand may have changed. */
  onSaving: () => void = () => {};
  /** Gestures sent and not answered yet. */
  private readonly going = new Set<Promise<unknown>>();
  private drag: Drag | null = null;

  constructor(
    readonly path: string,
    doc: BoardDoc,
    readonly deps: BoardDeps,
  ) {
    this.store = createBoardStore(doc);
    this.words = new BoardWords(path, () => this.title, () => this.onSaving());
    this.queue = new BoardQueue(deps.client, path, doc, (next) => showDoc(this.store, next), (server) => this.words.over(server));
    this.history = new BoardHistory(this.queue, () => this.store.setState({ canUndo: this.history.canUndo, canRedo: this.history.canRedo }));
  }

  get doc(): BoardDoc {
    return this.store.getState().doc;
  }

  get title(): string {
    return this.deps.title();
  }

  node(id: string) {
    return this.doc.nodes.find((n) => n.id === id);
  }

  /** Sends one gesture's changes. Resolves with what the core made, or
   * null when it refused them (the message is shown, the board reloaded). */
  commit(all: BoardChange[], options?: CommitOptions): Promise<Applied | null> {
    const changes = this.words.absorb(all);
    if (changes.length < all.length) {
      this.words.store();
      this.showWords();
      // Written on: a new try to save it.
      if (all.some((change) => (change.kind === "text" || change.kind === "edge") && !changes.includes(change))) void this.flush();
    }
    if (changes.length === 0) return Promise.resolve(null);
    const run = this.send(changes, options);
    this.going.add(run);
    this.onSaving();
    void run.finally(() => {
      this.going.delete(run);
      this.onSaving();
    });
    return run;
  }

  /** Where something on the board is: a connection is where it starts. Null when it is not on it any more. */
  private placeOf(id: string): { x: number; y: number } | null {
    const edge = this.doc.edges.find((e) => e.id === id);
    return this.node(edge?.from ?? id) ?? null;
  }

  /** Shows the words that wait as they are kept now, each with its mark. */
  private showWords(): void {
    this.queue.show();
    this.store.setState({ unsaved: this.words.ids });
  }

  private async send(changes: BoardChange[], options?: CommitOptions): Promise<Applied | null> {
    // Where each thing written on is, should it be gone when the words get there.
    const places = new Map(changes.flatMap((c) => (c.kind === "text" || c.kind === "edge" ? [[c.id, this.placeOf(c.id)] as const] : [])));
    try {
      const applied = await this.history.commit(changes, options);
      this.words.landed(changes);
      this.showWords();
      forgetPreview(this.path);
      return applied;
    } catch (err) {
      const said = err instanceof Dropped ? "the change before it was refused" : message(err);
      // Written on something that was deleted elsewhere meanwhile: the words go on a sticky in its place.
      const gone = changes.filter((c) => (c.kind === "text" || c.kind === "edge") && wordsOf(c).trim() !== "" && !this.placeOf(c.id)) as Extract<BoardChange, { kind: "text" | "edge" }>[];
      const kept = this.words.keep(changes.filter((c) => !(gone as BoardChange[]).includes(c)));
      this.showWords();
      if (gone.length > 0) {
        const again = gone.map((c): BoardChange => ({ kind: "sticky", text: wordsOf(c), x: places.get(c.id)?.x ?? 0, y: places.get(c.id)?.y ?? 0 }));
        this.deps.toast(`The board was not changed: ${said}. What you typed is on a new sticky`, "failed");
        void this.commit(again, { record: false });
      } else if (kept) {
        this.deps.toast(`The board was not changed: ${said}. What you typed is kept`, { failed: true, again: () => void this.flush() });
      } else this.failed(err);
      return null;
    }
  }

  /** Puts the words of open fields on the board, sends those kept from a refused change again, and waits for the answers. */
  async flush(): Promise<void> {
    this.words.write();
    for (const change of this.words.take()) void this.commit([change]);
    await Promise.all([...this.going]);
    await this.queue.idle();
  }

  /** How the board's saves stand, in the words of the foot of the window. */
  get saving(): SaveState {
    if (this.words.refused) return "failed";
    if (this.queue.busy || this.going.size > 0) return "saving";
    return this.words.typing ? "edited" : "saved";
  }

  /** Whether something done or typed on the board is not in its file. */
  get unsaved(): boolean {
    return this.queue.busy || this.going.size > 0 || this.words.any;
  }

  async undo(): Promise<void> {
    await this.step("Undone", this.history.undo());
  }

  async redo(): Promise<void> {
    await this.step("Redone", this.history.redo());
  }

  /** Says what an undo or a redo left alone, or that it was refused. */
  private async step(done: "Undone" | "Redone", run: Promise<Stepped>): Promise<void> {
    try {
      const { did, kept } = await run;
      if (did) forgetPreview(this.path);
      const words = leftAlone(done, kept, did);
      if (words) this.deps.toast(words);
    } catch (err) {
      this.failed(err);
    }
  }

  private failed(err: unknown): void {
    if (err instanceof Dropped) return;
    // Every step stays: a gesture that failed never became one, and an undo that failed is still there to try again.
    this.deps.toast(`The board was not changed: ${message(err)}`, "failed");
  }

  /** Reads the board again after it changed on disk, when nothing is on
   * its way; the view changes only if the board did. */
  async refresh(): Promise<void> {
    try {
      await this.queue.refresh();
    } catch {
      // Gone or unreadable for a moment (a sync mid-write): keep what shows.
    }
  }

  dragStart(ids: readonly string[]): void {
    this.drag = startDrag(this.store, ids);
  }

  get dragging(): Drag | null {
    return this.drag;
  }

  /** Ends a drag: one batch placing everything that moved. */
  dragStop(): void {
    const drag = this.drag;
    this.drag = null;
    this.store.setState({ moving: false });
    if (!drag) return;
    const shown = new Map(this.store.getState().nodes.map((n) => [n.id, n.position]));
    const changes: BoardChange[] = [];
    for (const id of drag.starts.keys()) {
      const node = this.node(id);
      const at = shown.get(id);
      if (!node || !at) continue;
      const x = Math.round(at.x);
      const y = Math.round(at.y);
      if (x !== node.x || y !== node.y) changes.push({ kind: "place", id, x, y });
    }
    void this.commit(changes);
  }

  /** Ends a resize. Title-only cards and folded sections keep the height
   * the file has for them: only their width changes. */
  resizeEnd(id: string, box: { x: number; y: number; width: number; height: number }): void {
    this.store.setState({ moving: false });
    const node = this.node(id);
    if (!node) return;
    const keepsHeight = shownRect(node).height !== rectOf(node).height;
    const place: BoardChange = {
      kind: "place",
      id,
      x: Math.round(box.x),
      y: Math.round(box.y),
      width: Math.max(1, Math.round(box.width)),
      height: keepsHeight ? node.height : Math.max(1, Math.round(box.height)),
    };
    if (place.x === node.x && place.y === node.y && place.width === node.width && place.height === node.height) return;
    void this.commit([place]);
  }
}
