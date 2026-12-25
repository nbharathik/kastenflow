// One open diagram's conversation with the editor in its frame: answers
// `configure` and `init`, keeps the source saved as it changes (the XML first,
// 800 ms after the last change; the picture, with the diagram inside it, once
// it has been still for 2 s, when the diagram is closed, when the tab is left
// and when the app closes), and says how it stands. A save that fails is tried
// again until it is written, and a change the vault will not take when the
// diagram is left is kept (left-unsaved.ts). Draw.io keeps its own Ctrl+Z
// history inside the frame; Kasten's undo for the file is History.
//
// It knows nothing of React or the frame: the component hands it the editor's
// messages and the way to post one, so it is tested against a stub.

import type { ThingPlace } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { ExportQueue, type Exported } from "./export-queue";
import { keepChange, land, leaveUnsaved, retryAfter, takeChange, tellLanded, type Landed } from "./left-unsaved";
import { titleOfPath } from "./names";
import { prettyXml } from "./pretty-xml";
import { bytesOfDataUri, configure, exportPicture, exportPng, layoutDiagram, load, showTemplates, textOfDataUri, turnPage, viewPlace, type EditorAction, type EditorEvent, type LayoutPreset } from "./protocol";
import type { EditorStatus, SessionOptions } from "./session-options";

export type { EditorStatus } from "./session-options";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export class DrawioSession {
  /** The file being edited: the one it was opened on, or the copy a conflict made. */
  path: string;
  /** The hash of what is on disk as this session last wrote or read it. */
  hash: string;
  /** The source as it was last saved or read. */
  saved: string;
  /** The latest source the editor sent, saved or not. */
  latest: string;
  ready = false;
  /** A place to bring into view; `turned` once the editor was sent to its page. */
  private wanted: { place: ThingPlace; turned: boolean } | null = null;

  private readonly o: Required<Pick<SessionOptions, "saveAfterMs" | "pictureAfterMs" | "exportWaitMs" | "silentAfterMs">> & SessionOptions;
  private pending: string | null = null;
  /** Why the last save failed, and how often it was put off since one went well. */
  private problem = "";
  private failures = 0;
  /** What is waiting is kept on this computer too. */
  private kept = false;
  /** The diagram is being closed: there is nobody to follow it to a copy, or to try again for. */
  private leaving = false;
  private silentTimer: ReturnType<typeof setTimeout> | null = null;
  private pictureStale = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private pictureTimer: ReturnType<typeof setTimeout> | null = null;
  private chain: Promise<void> = Promise.resolve();
  private readonly exports: ExportQueue;
  private done = false;
  /** Templates loaded whose plain copy has not been taken yet. */
  private templates = 0;
  /** Writes under way or waiting their turn. */
  private inflight = 0;
  /** The editor was handed what the file says now (`adopt`) and has not said it has it. */
  private adopted = false;
  /** The picture is missing or old, and nobody has asked the editor for one yet. */
  private undrawn: boolean;
  /** Whether the frame can be seen. Out of sight it has no size, and a picture drawn then has its words in the wrong places. */
  private seen = true;

  constructor(options: SessionOptions) {
    this.o = { saveAfterMs: 800, pictureAfterMs: 2000, exportWaitMs: 10_000, silentAfterMs: 20_000, ...options };
    this.exports = new ExportQueue((action) => this.o.post(action));
    this.path = options.path;
    this.undrawn = options.undrawn ?? false;
    this.hash = options.hash;
    this.saved = options.xml;
    this.latest = options.xml;
    if (this.editing) {
      this.putBack();
      this.listen(false);
    }
  }

  /** A change the vault did not take the last time is what the editor is given, on the version it was drawn on. */
  private putBack(): void {
    const change = takeChange(this.path);
    if (!change) return;
    if (change.xml === this.saved || prettyXml(change.xml) === this.saved) return keepChange(this.path, null);
    this.latest = change.xml;
    this.pending = change.xml;
    this.hash = change.hash;
    this.kept = true;
  }

  /** Waits for the editor: one that says nothing for this long is said to be silent, until it is heard of after all. */
  private listen(started: boolean): void {
    if (this.silentTimer) clearTimeout(this.silentTimer);
    this.silentTimer = setTimeout(() => this.status({ kind: "silent", started }), this.o.silentAfterMs);
  }

  private stopListening(): void {
    if (this.silentTimer) clearTimeout(this.silentTimer);
    this.silentTimer = null;
  }

  private get editing(): boolean {
    return (this.o.mode ?? "edit") === "edit";
  }

  private status(status: EditorStatus): void {
    this.o.onStatus?.(status);
  }

  /** Brings a place into view once the editor can. It answers with the page it is on, and is turned to the right one when that is another. */
  show(place: ThingPlace): void {
    this.wanted = { place, turned: false };
    if (this.ready) this.o.post(viewPlace(place));
  }

  private shownOn(page: number): void {
    const { wanted } = this;
    this.wanted = null;
    if (!wanted || wanted.turned || page === wanted.place.page) return;
    // Turned once: a page that was taken away since is not looked for again.
    this.wanted = { ...wanted, turned: true };
    const by = wanted.place.page > page ? 1 : -1;
    for (let at = page; at !== wanted.place.page; at += by) this.o.post(turnPage(by));
    this.o.post(viewPlace(wanted.place));
  }

  /** One message from the editor. */
  handle(event: EditorEvent | null): void {
    if (!event || this.done) return;
    switch (event.event) {
      case "configure":
        this.o.post(configure());
        break;
      case "viewbox":
        this.shownOn(event.page);
        break;
      case "init":
        this.o.post(load(this.latest, this.o.dark, { autosave: this.editing }));
        this.status({ kind: "loading" });
        if (this.editing) this.listen(true);
        break;
      case "load":
        this.ready = true;
        this.stopListening();
        this.status({ kind: "ready" });
        if (this.wanted) this.o.post(viewPlace(this.wanted.place));
        if (this.kept && this.failures === 0 && this.pending !== null) {
          useWorkspace.getState().toast(`The last change to “${titleOfPath(this.path)}”, which could not be saved before, was put back`);
          this.changed(this.pending);
        }
        if (this.o.mode === "png") void this.drawPng();
        else if (!this.editing) void this.drawAgain();
        // A template just loaded: the diagram is saved from the editor's own plain copy of it.
        else if (this.templates > 0) {
          this.templates -= 1;
          void this.adoptEditorCopy();
        } else if (this.adopted) {
          this.adopted = false;
          void this.redrawPicture();
        } else if (this.undrawn && !this.unsaved) {
          this.undrawn = false;
          void this.redrawPicture(true);
        }
        break;
      case "autosave":
        if (this.editing) this.changed(event.xml);
        break;
      case "save":
        // The editor was asked to save (its own shortcut): do it now.
        if (this.editing) {
          this.changed(event.xml);
          void this.flush();
        }
        break;
      case "export":
        this.exports.answer(event);
        break;
      case "openLink":
        this.o.onLink?.(event.href);
        break;
      case "template":
        // A template was picked in the editor's own dialog: it becomes the diagram. The editor sends it compressed (a blank one as
        // a bare model), so it is loaded, and what is saved is the plain copy the editor then gives of what it loaded.
        if (this.editing && event.xml) {
          this.templates += 1;
          this.o.post(load(event.xml, this.o.dark));
        }
        break;
      default:
        break;
    }
  }

  /** The file was renamed or moved, with everything saved first: what is drawn from now on is saved where it is now. */
  movedTo(path: string): void {
    this.path = path;
  }

  /** Asks the editor to show its template dialog (a new diagram from a template). */
  showTemplates(): void {
    this.o.post(showTemplates());
  }

  /** The editor's own plain XML of the diagram it holds, saved as a change. */
  private async adoptEditorCopy(): Promise<void> {
    const answer = await this.ask({ action: "export", format: "xml" });
    if (answer?.xml && !this.done) this.changed(answer.xml);
  }

  /** The frame is going away: nothing can be exported from it, so closing writes the source alone. */
  closing(): void {
    this.leaving = true;
    this.stopListening();
    this.ready = false;
  }

  /** The tab was hidden: what is waiting is written, the source alone. The editor stays as it is, with its own undo, and is still heard. */
  hidden(): Promise<void> {
    this.seen = false;
    return this.flush();
  }

  /** The tab is shown again: a picture that is out of date is drawn once the diagram has been still for a while, as after a change. */
  shown(): void {
    this.seen = true;
    if (this.pictureStale) this.pictureTimer ??= setTimeout(() => void this.makePicture(), this.o.pictureAfterMs);
  }

  private changed(xml: string): void {
    this.latest = xml;
    if (xml === this.saved && this.pending === null) return;
    this.pending = xml;
    this.pictureStale = true;
    this.status({ kind: "unsaved" });
    if (this.saveTimer) clearTimeout(this.saveTimer);
    if (this.pictureTimer) clearTimeout(this.pictureTimer);
    this.saveIn(this.o.saveAfterMs);
    this.pictureTimer = setTimeout(() => void this.makePicture(), this.o.pictureAfterMs);
  }

  private saveIn(ms: number): void {
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.run(() => this.saveSource());
    }, ms);
  }

  /** Runs one save after those before it, so each brings back the hash the last one left. */
  private run(step: () => Promise<void>): Promise<void> {
    this.inflight += 1;
    const guarded = () => step().finally(() => void (this.inflight -= 1));
    const next = this.chain.then(guarded, guarded);
    // The chain only keeps order; each step's own failure is reported by the step.
    this.chain = next.catch(() => {});
    return next;
  }

  /** Whether the editor holds something the file does not: a change not yet written, or a write under way. While it does, the file
   * must not be loaded over it. Never after the end: what could not be written then is kept and tried again elsewhere. */
  get unsaved(): boolean {
    return !this.done && (this.pending !== null || this.inflight > 0 || this.latest !== this.saved);
  }

  /** Whether a write of this session's own is under way, so a change to the file is probably that. */
  get writing(): boolean {
    return this.inflight > 0;
  }

  /** The file changed on disk (an agent's change was applied) while nothing here was unsaved: the editor loads what the file says,
   * as a tab opened now would, and the picture is drawn for it. The editor's own undo history starts over. False when there is
   * something unsaved to protect, or no editor to load it into. */
  adopt(xml: string, hash: string): boolean {
    if (!this.editing || this.done || !this.ready || this.unsaved) return false;
    this.hash = hash;
    this.saved = xml;
    this.latest = xml;
    this.pictureStale = true;
    this.adopted = true;
    if (this.pictureTimer) clearTimeout(this.pictureTimer);
    this.pictureTimer = null;
    this.o.post(load(xml, this.o.dark, { autosave: true }));
    return true;
  }

  /** Lays the diagram out with one of the editor's own layouts. What is waiting is written first, so History keeps the diagram as it
   * was; the laid-out diagram comes back as an autosave and is saved like any change. False when there is no editor to do it. */
  async tidy(preset: LayoutPreset): Promise<boolean> {
    if (!this.editing || !this.ready || this.done) return false;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (this.pending !== null) await this.run(() => this.saveSource());
    await this.chain;
    if (this.done) return false;
    this.o.post(layoutDiagram(preset));
    return true;
  }

  /** The picture for the source as it is, kept for that source alone: the source is not written again (it is the file as it was
   * loaded). A change made meanwhile has a picture of its own coming. */
  private async redrawPicture(quiet = false): Promise<void> {
    const drawn = this.latest;
    const hash = this.hash;
    const answer = await this.ask(exportPicture());
    const svg = answer ? textOfDataUri(answer.data) : null;
    if (svg === null || this.done || this.latest !== drawn || this.hash !== hash) return;
    try {
      await this.run(async () => void (await this.o.client.saveDiagramPreview(this.path, svg, hash)));
      this.pictureStale = false;
      if (quiet) this.o.onDrawn?.();
      else this.status({ kind: "saved" });
    } catch {
      // The source changed meanwhile, or the picture was refused: the next change's picture, or another turn, will do it.
    }
  }

  private async saveSource(): Promise<void> {
    const xml = this.pending;
    this.pending = null;
    if (xml === null || xml === this.saved) return;
    this.status({ kind: "saving" });
    try {
      this.took(await land(this.o.client, this.path, prettyXml(xml), null, await this.base()), xml);
    } catch (err) {
      return this.failed(xml, err);
    }
    // Its picture was drawn for a save that failed, or has none coming yet: a change leaves one timer, and a try that comes later none.
    if (this.pictureStale && !this.leaving) this.pictureTimer ??= setTimeout(() => void this.makePicture(), this.o.pictureAfterMs);
  }

  private async savePicture(xml: string, svg: string): Promise<void> {
    if (this.pending === xml) this.pending = null;
    this.status({ kind: "saving" });
    try {
      this.took(await land(this.o.client, this.path, prettyXml(xml), svg, await this.base()), xml);
      if (this.latest === xml) this.pictureStale = false;
    } catch (err) {
      this.failed(xml, err);
    }
  }

  /** The version a save is based on: known, but for a copy just made, which is read for it. */
  private async base(): Promise<string> {
    if (this.hash !== "") return this.hash;
    const copy = await this.o.client.diagram(this.path);
    // Changed by someone since: with no version to bring back, the save goes to another copy, not over it.
    if (copy.xml === prettyXml(this.saved)) this.hash = copy.hash;
    return this.hash;
  }

  /** What a save came to: the hash to bring back next, or the copy it went to, which is edited from now on. */
  private took(landed: Landed, xml: string): void {
    this.failures = 0;
    if (this.kept) keepChange(this.path, null);
    this.kept = false;
    this.hash = landed.hash;
    this.saved = xml;
    if (landed.how === "saved") return this.status(this.pending === null && this.latest === xml ? { kind: "saved" } : { kind: "unsaved" });
    const from = this.path;
    this.path = landed.path;
    if (this.leaving) return tellLanded(from, landed);
    this.o.onMoved?.(landed.path);
    this.status({ kind: "copy", path: landed.path });
  }

  /** A save that failed: the change goes on waiting, on this computer too, and is tried again. */
  private failed(xml: string, err: unknown): void {
    this.problem = message(err);
    if (xml !== this.saved) this.pending ??= xml;
    if (this.pending === null) return this.status({ kind: "no-picture", message: this.problem });
    this.status({ kind: "error", message: this.problem });
    this.kept = true;
    keepChange(this.path, { xml: this.pending, hash: this.hash });
    if (!this.saveTimer && !this.leaving && !this.done) this.saveIn(retryAfter(this.failures++));
  }

  /** Asks the editor for an export and waits for its answer; null when none comes in time. One at a time. */
  ask(action: EditorAction, waitMs = this.o.exportWaitMs): Promise<Exported | null> {
    return this.exports.ask(action, waitMs);
  }

  /** Draws the picture and keeps it with the source. */
  private async makePicture(waitMs = this.o.exportWaitMs): Promise<void> {
    if (this.pictureTimer) clearTimeout(this.pictureTimer);
    this.pictureTimer = null;
    if (!this.ready || !this.seen || this.done) return;
    // The source kept with the picture is the one the editor sent as the diagram changed, never the export's own copy of it: the
    // editor writes that one compressed, whatever it was told, and the picture's source is a file people read.
    const drawn = this.latest;
    const answer = await this.ask(exportPicture(), waitMs);
    const svg = answer ? textOfDataUri(answer.data) : null;
    if (!answer || svg === null) return;
    // A change made while it was drawn is not in it: the next change's picture (already waiting) is the one to keep.
    if (this.latest !== drawn) return;
    await this.run(() => this.savePicture(drawn, svg));
  }

  /** Render mode: the picture for the source as it is, kept only for that source. */
  private async drawAgain(): Promise<void> {
    const answer = await this.ask(exportPicture());
    const svg = answer ? textOfDataUri(answer.data) : null;
    let ok = false;
    if (svg !== null) {
      try {
        await this.o.client.saveDiagramPreview(this.path, svg, this.hash);
        ok = true;
      } catch {
        // The source changed meanwhile, or the picture was refused: another turn will do it.
      }
    }
    this.finish(ok);
  }

  /** Png mode: the diagram as the editor draws it into a PNG, which no picture saved beside the source can be (a canvas will not take
   * the labels the editor writes into an SVG). */
  private async drawPng(): Promise<void> {
    const answer = await this.ask(exportPng(this.o.scale ?? 2));
    const bytes = answer ? bytesOfDataUri(answer.data) : null;
    this.o.onPng?.(bytes);
    this.finish(bytes !== null);
  }

  private finish(ok: boolean): void {
    if (this.done) return;
    this.done = true;
    this.o.onDone?.(ok);
  }

  /** Writes what is waiting now, and the picture when it is out of date: when the diagram is closed or left, or the app closes. */
  async flush(): Promise<void> {
    if (!this.editing || this.done) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (this.pending !== null) await this.run(() => this.saveSource());
    if (this.pictureStale && this.ready) await this.makePicture(1500);
    await this.chain;
  }

  /** Stops the timers and ignores the editor from now on. Flush first: a change that is still waiting then could not be saved, and is kept to be tried again. */
  dispose(): void {
    if (this.done) return;
    this.done = true;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    if (this.pictureTimer) clearTimeout(this.pictureTimer);
    this.saveTimer = this.pictureTimer = null;
    this.stopListening();
    this.exports.stop();
    if (this.pending !== null) leaveUnsaved(this.o.client, this.path, { xml: this.pending, hash: this.hash }, this.problem);
  }
}
