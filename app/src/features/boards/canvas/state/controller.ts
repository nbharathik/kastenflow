// One open board: its view store, the queue that saves its batches and the
// undo history. Every change to the board goes through `commit`, one batch
// per gesture; a refused batch shows its message and the board is read
// again from disk.

import type { NodeChange } from "@xyflow/react";

import { say } from "../../../../lib/say";
import type { BoardChange, NoteFile, NoteMeta, VaultClient } from "../../../../lib/vault/types";
import type { NoticeHow } from "../../../workspace/notices";
import type { SaveState } from "../../../workspace/page/page-session";
import type { Draft, OpenHow } from "../../../workspace/store";
import type { BoardDoc } from "../model/apply";
import type { FlowNode } from "../model/flow";
import { rectOf, shownRect } from "../model/geometry";
import { leftAlone } from "../model/still-mine";
import { forgetPreview } from "../nodes/nested-preview";
import type { CommitOptions, Stepped } from "./history";
import { BoardHistory } from "./history";
import { BoardQueue, Dropped, type Applied } from "./queue";
import { createBoardStore, nodesChanged, select, showDoc, startDrag, type BoardStore, type Drag } from "./store";
import { Snapping, createGuides, type View } from "./snapping";
import type { WindowStep } from "./window-step";
import { BoardWords, wordsOf } from "./words";

/** What a board needs from the rest of the app. */
export interface BoardDeps {
  client: Pick<VaultClient, "board" | "boardApply" | "createBoard" | "saveAsset" | "importSource" | "importDiagram">;
  notes(): readonly NoteMeta[];
  toast(text: string, how?: NoticeHow): void;
  open(path: string, how: OpenHow): void;
  /** A new note, not opened. */
  create(draft: Draft): Promise<NoteFile | null>;
  /** The board is at `path` now. */
  moved?(path: string): void;
  /** Reads the lists of notes again, after notes were made or put away. */
  refresh?(): Promise<void>;
  /** Moves a note to the trash (with the app's own undo toast), as a step the board's undo takes back too. */
  trash(path: string): Promise<WindowStep | null | void>;
  /** What is done with the note of a new card while nothing is written in it. */
  fresh?: FreshNotes;
  /** Goes to another board in this tab (a nested one, or back up). */
  enter(path: string): void;
  /** What a person calls this board. */
  title(): string;
}

export interface FreshNotes {
  /** Whether the note is still as it was made. */
  untouched(note: NoteFile): Promise<boolean>;
  /** Puts it in the trash without a word; where it went, or null when it stays. */
  putAway(note: NoteFile): Promise<string | null>;
  /** Brings it back; false when it did not come back to its old path. */
  bringBack(trashed: string, note: NoteFile): Promise<boolean>;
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
  /** What of the board is on screen, told by the canvas that shows it. */
  view: () => View | null = () => null;
  /** The lines shown while something is dragged into line, and what works them out. */
  readonly guides = createGuides();
  private snapping: Snapping | null = null;
  /** The size the last resize was given. */
  private sized: { id: string; width: number; height: number } | null = null;

  constructor(
    public path: string,
    doc: BoardDoc,
    readonly deps: BoardDeps,
  ) {
    this.store = createBoardStore(doc);
    this.words = new BoardWords(path, () => this.title, () => this.onSaving());
    this.queue = new BoardQueue(deps.client, path, doc, (next) => showDoc(this.store, next), (server) => this.words.over(server));
    this.history = new BoardHistory(this.queue, () => this.store.setState({ canUndo: this.history.canUndo, canRedo: this.history.canRedo }));
  }

  /** The board was renamed or moved: from here on everything is about it there. */
  moveTo(path: string): void {
    this.path = path;
    this.deps.moved?.(path);
    this.queue.path = path;
    this.words.moveTo(path);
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

  /** Whether something on the board still takes words: a sticky that became a note elsewhere shows its note's. */
  private takesWords(id: string): boolean {
    return this.placeOf(id) !== null && this.node(id)?.kind !== "file";
  }

  private async send(changes: BoardChange[], options?: CommitOptions, again = false): Promise<Applied | null> {
    // Where each thing written on is, should it be gone when the words get there.
    const places = new Map(changes.flatMap((c) => (c.kind === "text" || c.kind === "edge" ? [[c.id, this.placeOf(c.id)] as const] : [])));
    try {
      const applied = await this.history.commit(changes, options);
      this.words.landed(changes);
      this.showWords();
      forgetPreview(this.path);
      return applied;
    } catch (err) {
      // Nothing was wrong with it, only with the one before: it is sent once more, on the board as it is now.
      if (err instanceof Dropped && !again) return this.send(changes, options, true);
      const said = err instanceof Dropped ? "the change before it was refused" : message(err);
      // Written on something that was deleted, or made a note, elsewhere meanwhile: the words go on a sticky in its place.
      const gone = changes.filter((c) => (c.kind === "text" || c.kind === "edge") && wordsOf(c).trim() !== "" && !this.takesWords(c.id)) as Extract<BoardChange, { kind: "text" | "edge" }>[];
      const kept = this.words.keep(changes.filter((c) => !(gone as BoardChange[]).includes(c)));
      this.showWords();
      if (gone.length > 0) {
        const again = gone.map((c): BoardChange => ({ kind: "sticky", text: wordsOf(c), x: places.get(c.id)?.x ?? 0, y: places.get(c.id)?.y ?? 0 }));
        this.deps.toast(`The board was not changed: ${said}. What you typed is on a new sticky`, "failed");
        void this.commit(again, { record: false });
      } else if (kept) {
        this.deps.toast(`The board was not changed: ${said}. What you made is kept`, { failed: true, again: () => void this.flush() });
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

  /** Moves a card's note to the trash; the card stays, marked missing. */
  async trashNote(path: string): Promise<void> {
    const step = await this.deps.trash(path);
    if (step) this.history.alongside(step);
    await this.refresh();
  }

  async undo(): Promise<void> {
    await this.step("Undone", this.history.undo());
  }

  async redo(): Promise<void> {
    await this.step("Redone", this.history.redo());
  }

  /** Takes the last step back without a way to do it again, when it is `group`'s. */
  async takeBack(group: string): Promise<boolean> {
    try {
      return await this.history.takeBack(group);
    } catch (err) {
      this.failed(err);
      return false;
    }
  }

  /** Says what an undo or a redo left alone, or that it was refused. */
  private async step(done: "Undone" | "Redone", run: Promise<Stepped>): Promise<void> {
    try {
      const { did, kept, notes, back } = await run;
      if (did) forgetPreview(this.path);
      if (notes) void this.deps.refresh?.();
      const words = leftAlone(done, kept, did);
      if (words) this.deps.toast(words);
      else if (did) say(done);
      // For the keys, what came back is where they are.
      if (back && this.store.getState().byKeys) {
        select(this.store, back);
        this.store.setState({ cursor: back[0]!, resume: null });
      }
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
    this.lineUp(ids, new Set(this.drag.starts.keys()));
  }

  /** A resize starts: the bars step aside, and its edges line up. */
  resizeStart(id: string): void {
    this.store.setState({ moving: true, menu: null });
    this.lineUp([id], new Set([id]));
  }

  private lineUp(held: readonly string[], moving: ReadonlySet<string>): void {
    this.snapping?.end();
    this.sized = null;
    this.snapping = new Snapping({ nodes: this.doc.nodes, hidden: this.store.getState().hidden, moving, held, view: () => this.view() }, this.guides);
  }

  /** React Flow's changes to the nodes; what is dragged or resized lines up on the way. */
  nodesChanged(changes: NodeChange<FlowNode>[]): void {
    const { snapping, sized } = this;
    // React Flow ends a resize with the size by the pointer, right after it was put in line.
    const settle = (c: NodeChange<FlowNode>) => (sized && c.type === "dimensions" && c.id === sized.id && c.resizing === false ? { ...c, dimensions: { width: sized.width, height: sized.height } } : c);
    const lined = !snapping ? changes.map(settle) : this.drag ? snapping.drag(changes) : snapping.resize(changes);
    nodesChanged(this.store, lined, this.drag);
  }

  get dragging(): Drag | null {
    return this.drag;
  }

  /** Ends a drag: one batch placing everything that moved. */
  dragStop(): void {
    const drag = this.drag;
    this.drag = null;
    this.snapping?.end();
    this.snapping = null;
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
  resizeEnd(id: string, asked: { x: number; y: number; width: number; height: number }): void {
    const box = this.snapping?.placed ?? asked;
    this.sized = { id, width: box.width, height: box.height };
    this.snapping?.end();
    this.snapping = null;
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
