// The editor's state, kept beside the engine: which slide is shown, what is
// selected, the tool, and where saving stands. Every change to the deck goes
// through the engine's operations (its undo and its changes are the single
// source of truth); this class only follows them and keeps the selection
// sensible. Views subscribe and read `state`.

import { DeckEngine, type Changes, type Deck, type Element, type Slide, SlidesError } from "@kasten-slides/wasm";

import { seenSlide } from "../animation/replace/look.ts";
import type { SlidesHost } from "../host.ts";
import { Clipboard } from "./clipboard.ts";
import { ElementCommands } from "./elements.ts";
import { Exports } from "./exporting.ts";
import { Imports } from "./importing.ts";
import { AccessCommands } from "./access.ts";
import { MarkCommands } from "./marks.ts";
import { PageAids } from "./page-aids.ts";
import { ReviewCommands } from "./review.ts";
import { followReferences } from "./references.ts";
import { SaveQueue } from "./save.ts";
import { followChange, followLoad, same } from "./follow.ts";
import { scopeOf } from "./scope.ts";
import { SlideClipboard } from "./slide-clipboard.ts";
import { SlideCommands } from "./slides.ts";
import { StepCommands } from "./steps.ts";
import { StepLog } from "../undo-history/step-log.ts";
import type { CellSelection } from "../table/cells.ts";
import { TableCommands } from "../table/commands.ts";
import { TextCommands } from "./text-commands.ts";
import type { EditStart, EditorState, Tool } from "./types.ts";

export interface SessionOptions {
  /** Milliseconds after the last change before the deck is saved. */
  saveDelay?: number;
  /** Told about an operation that could not be done, in words for a person. */
  onError?: (message: string) => void;
}

type How = "replace" | "add" | "toggle";

export class EditorSession {
  readonly host: SlidesHost;
  readonly slides = new SlideCommands(this);
  readonly steps = new StepCommands(this);
  readonly elements = new ElementCommands(this);
  readonly text = new TextCommands(this);
  readonly clipboard = new Clipboard(this);
  /** What is done to the cells picked in a table: words, rows and columns, merging, fill. */
  readonly tables = new TableCommands(this);
  /** Copy, cut and paste of slides, for the filmstrip and the grid. */
  readonly slideClipboard = new SlideClipboard(this);
  readonly exports = new Exports(this);
  readonly imports = new Imports(this);
  readonly marks = new MarkCommands(this);
  /** Footer and date, rulers and guides, and the touching up of pictures and tables. */
  readonly aids = new PageAids(this);
  /** Comments on slides and elements: leave, answer, settle. */
  readonly review = new ReviewCommands(this);
  /** What a slide tells a person who cannot see it, and the fixes the accessibility panel makes. */
  readonly access = new AccessCommands(this);
  /** The steps of undo as a list of names, for the undo history panel. */
  readonly stepLog = new StepLog();
  private readonly saver: SaveQueue;
  private readonly onError: (message: string) => void;
  private readonly listeners = new Set<() => void>();
  private readonly disposers: (() => void)[] = [];
  /** How the text box or table cell that is open puts the words typed so far into the deck: it registers while it is open. */
  private readonly openWriters = new Set<() => void>();
  /** What still reads the deck after a wait, such as an export that is fetching its pictures. */
  private readonly working = new Set<Promise<unknown>>();
  private disposed = false;
  /** The engine's memory is given back: nothing can be asked of it any more. */
  private freed = false;
  private readonly engine: DeckEngine;
  private taken = 0;
  private stopListening: () => void = () => {};
  private readonly stopReferences: () => void;
  private current: EditorState;
  private revision = 0;
  /** Set while undo or redo runs, so the view can follow what they changed. */
  private replaying: "undo" | "redo" | null = null;
  /** Set while a command that puts elements elsewhere runs, so the view can glide them there. */
  private gliding = false;

  constructor(engine: DeckEngine, host: SlidesHost, options: SessionOptions = {}) {
    this.engine = engine;
    this.host = host;
    this.onError = options.onError ?? ((message) => host.notify?.(message, "failed"));
    const first = engine.deck.slides[0];
    this.current = {
      deck: engine.deck,
      slideId: first?.id ?? "",
      selection: [],
      inside: [],
      slideSelection: first ? [first.id] : [],
      editing: null,
      cells: null,
      editFrom: null,
      tool: "select",
      ...this.history(),
      saving: { status: "saved" },
      revision: 0,
      settle: null,
    };
    this.saver = new SaveQueue({
      host,
      text: () => this.engine.save(),
      report: (saving) => this.patch({ saving }),
      delay: options.saveDelay ?? 700,
    });
    // The deck as opened is what the host holds: opening writes nothing.
    this.saver.markClean(engine.save());
    this.listen();
    this.stopReferences = followReferences(host, this.onError);
  }

  // ---- reading

  get state(): EditorState {
    return this.current;
  }

  get deck(): Deck {
    return this.current.deck;
  }

  /** The slide on the canvas. */
  get slide(): Slide {
    return this.current.deck.slides.find((s) => s.id === this.current.slideId) ?? this.current.deck.slides[0]!;
  }

  /** The elements the person works among: the slide's own, or what the group they went into holds. Where an animation waits beside its original, the one that is looked at. */
  get scope(): readonly Element[] {
    return scopeOf(seenSlide(this), this.current.inside);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): EditorState => this.current;

  /** The engine, for the commands in this folder. Views use the commands, not this. */
  get core(): DeckEngine {
    return this.engine;
  }

  // ---- state

  /** Merges `changes` into the state and tells the views. */
  patch(changes: Partial<EditorState>): void {
    this.current = { ...this.current, ...changes };
    for (const listener of [...this.listeners]) listener();
  }

  private history() {
    return {
      canUndo: this.engine.canUndo,
      canRedo: this.engine.canRedo,
      undoLabel: this.engine.undoLabel,
      redoLabel: this.engine.redoLabel,
    };
  }

  /** Whether the session was disposed, or is about to be: a view needs another to go on. */
  get ended(): boolean {
    return this.disposed;
  }

  /** Runs an engine call; a refused operation is reported and answers undefined. */
  run<T>(call: () => T): T | undefined {
    // Something waited for came back after the deck was closed: there is nothing left to change, and nothing to tell.
    if (this.freed) return undefined;
    try {
      return call();
    } catch (thrown) {
      const error = SlidesError.from(thrown);
      this.onError(error.message);
      return undefined;
    }
  }

  private listen(): void {
    this.stopListening = this.engine.subscribe((deck, changes, joined) => this.follow(deck, changes, joined));
  }

  /** The engine changed: keep the slide, selection and history in step, and save. */
  private follow(deck: Deck, changes: Changes, joined: boolean): void {
    const before = this.current;
    const followed = followChange(before, deck, changes, this.replaying);
    this.revision += 1;
    const nothing = Object.keys(changes.slides).length === 0 && !changes.order && !changes.theme && !changes.meta;
    this.stepLog.note(this.replaying, this.engine.undoLabel, nothing || joined);
    this.patch({
      deck,
      ...followed,
      ...this.history(),
      // A change never settles a conflict: only loading their version or keeping the editor's does.
      saving: this.saver.conflicted ? before.saving : { status: "unsaved" },
      revision: this.revision,
      settle: this.replaying ?? (this.gliding ? "glide" : null),
    });
    this.saver.schedule();
  }

  /** Runs a change after which the elements it moved glide to their new places: the view reads `state.settle`. */
  glide<T>(change: () => T): T {
    const was = this.gliding;
    this.gliding = true;
    try {
      return change();
    } finally {
      this.gliding = was;
    }
  }

  // ---- navigation and selection

  goTo(slideId: string): void {
    if (slideId === this.current.slideId || !this.current.deck.slides.some((s) => s.id === slideId)) return;
    this.patch({ slideId, selection: [], inside: [], editing: null, cells: null, slideSelection: [slideId] });
  }

  /** Moves by `delta` slides (or to the ends with -Infinity / Infinity). */
  goBy(delta: number): void {
    const slides = this.current.deck.slides;
    const at = slides.findIndex((s) => s.id === this.current.slideId);
    const to = Math.min(Math.max(at + delta, 0), slides.length - 1);
    const next = slides[to];
    if (next) this.goTo(next.id);
  }

  /** Selects elements on the slide: `replace` them, `add` to the selection, or `toggle` each. */
  select(ids: readonly string[], how: How = "replace"): void {
    const onSlide = new Set(this.scope.map((e) => e.id));
    const wanted = ids.filter((id) => onSlide.has(id));
    let selection: string[];
    if (how === "replace") selection = wanted;
    else if (how === "add") selection = [...new Set([...this.current.selection, ...wanted])];
    else {
      const chosen = new Set(this.current.selection);
      for (const id of wanted) {
        if (!chosen.delete(id)) chosen.add(id);
      }
      selection = [...chosen];
    }
    // Nothing to change only when the slides picked in the filmstrip are already just the one shown: a click on empty canvas, which
    // selects nothing, still takes several picked slides back to it.
    const alone = same(this.current.slideSelection, [this.current.slideId]);
    // Choosing the table whose cells are picked again leaves the cells picked; anything else takes them off.
    const cells = selection.length === 1 && selection[0] === this.current.cells?.table ? this.current.cells : null;
    if (same(selection, this.current.selection) && this.current.editing === null && alone && cells === this.current.cells) return;
    const editing = this.current.editing && selection.length === 1 && selection[0] === this.current.editing ? this.current.editing : null;
    this.patch({ selection, editing, cells, slideSelection: [this.current.slideId] });
  }

  /**
   * Picks cells of a table, selecting the table: the one thing selected. Null takes the cells off and leaves the table selected (the frame).
   * Nothing is open for writing afterwards; `startEditingCell` opens a cell.
   */
  selectCells(cells: CellSelection | null): void {
    this.tables.pick(cells);
  }

  /** Opens the cell at the focus of `cells` for writing, with the caret where `from` says (a press) or at the end of its words. */
  startEditingCell(cells: CellSelection, from?: EditStart): void {
    this.tables.open(cells, from);
  }

  selectAll(): void {
    this.select(this.scope.filter((e) => !e.locked).map((e) => e.id));
  }

  /**
   * Goes into a group of the elements now in view, so that what it holds is what is selected, hit and moved (a double
   * click on it). `child` is the element to select in it.
   */
  enterGroup(id: string, child?: string): void {
    const group = this.scope.find((e) => e.id === id);
    if (group?.type !== "group") return;
    const wanted = child && group.children.some((c) => c.id === child) ? [child] : [];
    this.patch({ inside: [...this.current.inside, id], selection: wanted, editing: null, cells: null, slideSelection: [this.current.slideId] });
  }

  /** Goes up one level out of the groups gone into, and selects the group left, so that the next step up is plain. Answers whether there was a level to leave. */
  leaveGroup(): boolean {
    const { inside } = this.current;
    const left = inside[inside.length - 1];
    if (left === undefined) return false;
    this.patch({ inside: inside.slice(0, -1), selection: [left], editing: null, cells: null });
    return true;
  }

  /** Comes out of every group gone into, selecting nothing. */
  leaveGroups(): void {
    if (this.current.inside.length > 0) this.patch({ inside: [], selection: [], editing: null, cells: null });
  }

  /**
   * Selects slides in the filmstrip; the first (or the one asked for) is shown. Choosing slides is leaving the slide's elements: they are
   * no longer selected, a text box is no longer open, and no group is gone into, even when the slide shown is the same one, so that
   * only one thing looks selected and a key goes to the slides.
   */
  selectSlides(ids: readonly string[], show?: string): void {
    const alive = new Set(this.current.deck.slides.map((s) => s.id));
    const chosen = ids.filter((id) => alive.has(id));
    if (chosen.length === 0) return;
    const slideId = show && chosen.includes(show) ? show : chosen[0]!;
    this.patch({ slideSelection: chosen, slideId, selection: [], inside: [], editing: null, cells: null, editFrom: null });
  }

  setTool(tool: Tool): void {
    if (tool !== this.current.tool) this.patch({ tool, editing: tool === "select" ? this.current.editing : null, ...(tool === "select" ? {} : { cells: null }) });
  }

  /** Starts editing an element's text, selecting only it. `from` is the press that began it, where there was one: the caret goes there. */
  startEditing(id: string, from?: EditStart): void {
    if (!this.scope.some((e) => e.id === id)) return;
    this.patch({ selection: [id], editing: id, cells: null, editFrom: from ?? null, tool: "select" });
  }

  stopEditing(): void {
    if (this.current.editing !== null) this.patch({ editing: null, editFrom: null });
  }

  // ---- history

  /** Takes back the last step. What is typed in an open box and not in the deck yet is the newest thing done, so it goes in first and is taken back. */
  undo(): void {
    this.commitOpen();
    this.takeBack();
  }

  redo(): void {
    this.commitOpen();
    this.replay("redo");
  }

  /** Takes back the last step and asks no open box for its words: for the box whose step it is (`text-ui/open-words.ts`). */
  takeBack(): void {
    this.replay("undo");
  }

  private replay(direction: "undo" | "redo"): void {
    this.replaying = direction;
    try {
      this.run(() => (direction === "undo" ? this.engine.undo() : this.engine.redo()));
    } finally {
      this.replaying = null;
    }
  }

  // ---- files

  /**
   * Called by an open text box or table cell: `write` puts the words typed so far into the deck, and is run before every save and undo and when
   * the editor closes, so words not yet handed over (they were typed a moment ago) are in the file. Returns how to forget it.
   */
  registerOpenWriter(write: () => void): () => void {
    this.openWriters.add(write);
    return () => void this.openWriters.delete(write);
  }

  /** Puts the words typed in the open text box or cell into the deck. */
  commitOpen(): void {
    for (const write of [...this.openWriters]) write();
  }

  /** Saves now, the words typed in an open text box or cell too. */
  flush(): Promise<void> {
    this.commitOpen();
    return this.saver.flush();
  }

  /** Whether the deck has changes that are not saved. Ask after `flush`: the words in an open text box are not counted before. */
  get unsaved(): boolean {
    return !this.freed && this.saver.unsaved;
  }

  /** Puts the editor's version in the file even though the file changed. */
  overwrite(): Promise<void> {
    this.commitOpen();
    return this.saver.flush({ overwrite: true });
  }

  /**
   * The file changed outside the editor. With nothing unsaved it is taken as
   * it is; with unsaved changes the two are set side by side as a conflict.
   * Words typed a moment ago in an open box or field are changes too, though
   * the deck does not have them yet.
   */
  receive(text: string): void {
    if (this.freed || this.saver.isOwn(text)) return;
    this.commitOpen();
    if (this.current.saving.status === "saved") this.load(text);
    else this.saver.hold(text);
  }

  /** After a conflict: the file's version becomes the deck. One undo brings the version given up back. */
  takeTheirs(theirs: string): void {
    this.commitOpen();
    this.load(theirs);
  }

  /**
   * The host changed the file for the editor (a script run) and answers with the text it wrote: the deck becomes it, and the file is
   * known as written so its echo is not a conflict. Only when everything is saved; answers false (and does nothing) otherwise or when
   * the text is not a deck, so the file watcher's `receive` goes on as before.
   */
  adopt(text: string): boolean {
    if (this.saver.isOwn(text)) return true;
    return this.current.saving.status === "saved" && this.load(text);
  }

  /** How often the deck became the text of its file: a change that comes with a higher number was made outside the editor. */
  get outsideChanges(): number {
    return this.taken;
  }

  /**
   * The deck becomes the text of its file: theirs after a conflict, or a change made outside. It is one step of undo, and the steps
   * before it stay: an assistant's change, say, is taken back with the same key as the person's own. Answers whether the text is a deck.
   */
  load(text: string): boolean {
    const before = this.current;
    // Counted before those who follow the deck are told of the change.
    this.taken += 1;
    if (!this.run(() => this.engine.takeIn(text))) {
      this.taken -= 1;
      return false;
    }
    // The file says it already: nothing waits to be saved.
    this.saver.markClean(text);
    this.host.synced?.(text);
    this.patch({ ...followLoad(before, this.engine.deck), saving: { status: "saved" }, settle: null });
    return true;
  }

  /** Calls `stop` when the session is disposed: for what follows this session from outside, such as its lint service. */
  onDispose(stop: () => void): void {
    this.disposers.push(stop);
  }

  /** Keeps the engine until `work` has ended, also when the deck is closed meanwhile: for what reads the deck again after a wait. */
  async whileWorking<T>(work: Promise<T>): Promise<T> {
    this.working.add(work);
    try {
      return await work;
    } finally {
      this.working.delete(work);
    }
  }

  /** Stops following the engine, writes what is unsaved, lets running work end and frees the engine's WebAssembly memory. */
  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    try {
      // Before the engine is let go: what is typed in an open box is written with the rest.
      this.commitOpen();
      this.stopListening();
      this.stopReferences();
      await this.saver.flush();
      while (this.working.size > 0) await Promise.allSettled(this.working);
    } finally {
      for (const stop of this.disposers.splice(0)) stop();
      this.listeners.clear();
      this.openWriters.clear();
      this.freed = true;
      this.engine.dispose();
    }
  }
}
