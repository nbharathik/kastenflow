// The editor's own state, the part that is about the window and not the deck:
// which view is shown, which panel is open, the zoom, dialogs, and the paint
// format in hand. Commands change it through these methods, so a menu, a key
// and a button all do the same thing. What it holds is in `ui-state-types.ts`, how it starts in `ui-state-defaults.ts`.

import type { TransitionKind } from "@kasten-slides/wasm";

import { type Room, filmstripShown, notesShown } from "./chrome/room.ts";
import { ExportWatch } from "./exporting/watch.ts";
import { saveNotesOpen } from "./notes/height.ts";
import { type SeeAs, backRowZoom } from "./see-as/looks.ts";
import { Areas } from "./select-all/areas.ts";
import type { TextHandle } from "./text-handle.ts";
import { LINT_BADGES_KEY, NEW_SLIDES_KEY, NEW_SLIDES_MODE_KEY, writeChoice, writeFlag } from "./ui-prefs.ts";
import { startState } from "./ui-state-defaults.ts";
import type { ContextMenuState, DialogName, DockName, EditorActions, NewSlides, PaintFormat, PanelName, UiMemory, UiState, ViewMode, ZoomIntent } from "./ui-state-types.ts";

export * from "./ui-state-types.ts";

export const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

export class EditorUi {
  private current: UiState = startState();
  private readonly listeners = new Set<() => void>();
  private hostActions: EditorActions = {};
  private notesCaret = false;
  private zoomIntent: ZoomIntent = {};
  /** The zoom before the slide was looked at from the back row. */
  private zoomBefore: "fit" | number = "fit";
  /** The zoom a wheel or a pinch last asked for, and what it was shown as (Fit and 100% are settled on): where the next step goes on from. */
  private asked: { zoom: number; shown: "fit" | number } | null = null;
  /** Where the focus last was in the editor, and the regions that select all of what they hold: what select all reads. */
  readonly areas = new Areas();
  /** The file that is being made of the deck, one at a time: the title bar shows how far it is. */
  readonly exporting = new ExportWatch();
  /**
   * True for the editor inside the layout designer, whose slide is a layout being drawn: what belongs to a slide of the deck (its own
   * layout, the theme, the transition) is not offered there. Set once, when the designer opens; it never changes while the editor lives.
   */
  designing = false;
  /** What the editor's window keeps that no view draws from: the filmstrip's width and scroll. A host can keep it with the rest (`ui-snapshot.ts`). */
  readonly memory: UiMemory = { filmstripWidth: null, filmstripScroll: 0 };
  private readonly memoryListeners = new Set<() => void>();

  subscribeMemory = (listener: () => void): (() => void) => {
    this.memoryListeners.add(listener);
    return () => this.memoryListeners.delete(listener);
  };

  /** Notes a change to `memory`; the listeners are told only when something differs. */
  remember(changes: Partial<UiMemory>): void {
    const differs = (Object.keys(changes) as (keyof UiMemory)[]).some((key) => changes[key] !== undefined && changes[key] !== this.memory[key]);
    if (!differs) return;
    Object.assign(this.memory, changes);
    for (const listener of [...this.memoryListeners]) listener();
  }

  /** What the host lets the editor do: present, export, print, leave. Set by the editor component; regions read it with `useUiState`. */
  get actions(): EditorActions {
    return this.hostActions;
  }

  set actions(actions: EditorActions) {
    this.hostActions = actions;
    this.patch({ actionsRevision: this.current.actionsRevision + 1 });
  }

  get state(): UiState {
    return this.current;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): UiState => this.current;

  private patch(changes: Partial<UiState>): void {
    this.current = { ...this.current, ...changes };
    for (const listener of [...this.listeners]) listener();
  }

  setView(view: ViewMode): void {
    this.patch({ view });
  }

  /** Opens a panel, or closes it if it is the one open. */
  togglePanel(panel: PanelName): void {
    this.openPanel(this.current.panel === panel ? null : panel);
  }

  /** Opens a panel in the place at the right, where one thing stands at a time: the column makes way. Null closes the panel, and leaves the column as it is. */
  openPanel(panel: PanelName | null): void {
    this.patch(panel === null ? { panel } : { panel, dock: null, filmstripAsked: false });
  }

  /** Opens the column on the assistant or the deck notes in the panel's place, or closes it with null, which leaves a panel as it is. */
  openDock(dock: DockName | null): void {
    if (dock !== this.current.dock) this.patch(dock === null ? { dock } : { dock, panel: null, filmstripAsked: false });
  }

  /** Opens the column on `dock`, or closes it if that is what it shows. */
  toggleDock(dock: DockName): void {
    this.openDock(this.current.dock === dock ? null : dock);
  }

  openDialog(dialog: DialogName | null): void {
    this.patch({ dialog });
  }

  /**
   * Zooms to `zoom`. The canvas keeps the point of the slide under `how.about` (a place in the window; the middle of the stage
   * when none is given) where it is, and glides there unless `how.instant` says the zoom is following a wheel or a pinch,
   * which is its own motion.
   */
  setZoom(zoom: "fit" | number, how: ZoomIntent = {}): void {
    this.zoomIntent = how;
    // The back row is a size of the slide: another size is the end of it.
    this.patch({ zoom: zoom === "fit" ? zoom : Math.min(Math.max(zoom, 0.1), 8), ...(this.current.seeAs === "back-row" ? { seeAs: null } : {}) });
  }

  /** Looks at the slide in another way, or as it is with null. From the back row the slide is small, and afterwards as large as it was. */
  setSeeAs(look: SeeAs | null, slideWidth = 960): void {
    const before = this.current.seeAs;
    if (look === before) return;
    const usual = before === "back-row" ? this.zoomBefore : this.current.zoom;
    this.zoomBefore = usual;
    this.zoomIntent = {};
    this.patch({ seeAs: look, zoom: look === "back-row" ? backRowZoom(slideWidth) : usual });
  }

  /** What the last zoom was asked to do besides change the number; read once by the canvas that draws it. */
  takeZoomIntent(): ZoomIntent {
    const how = this.zoomIntent;
    this.zoomIntent = {};
    return how;
  }

  /**
   * Zooms by a factor about a place in the window (a wheel or a pinch), at once. Near "fit" and 100% it settles on them, and
   * keeps the zoom that was asked for behind them, so a slow wheel or pinch goes on through them rather than sticking.
   * `to` is where the place goes in the window, when it is carried (the fingers of a pinch travel): it stays under `about` otherwise.
   */
  zoomBy(factor: number, about?: { x: number; y: number }, to?: { x: number; y: number }): void {
    const shown = this.current.zoom === "fit" ? this.current.fitZoom : this.current.zoom;
    const base = this.asked && this.asked.shown === this.current.zoom ? this.asked.zoom : shown;
    const next = Math.min(Math.max(base * factor, 0.1), 8);
    const near = (target: number) => Math.abs(next / target - 1) < 0.02;
    const landed: "fit" | number = near(this.current.fitZoom) ? "fit" : near(1) ? 1 : next;
    this.asked = { zoom: next, shown: landed };
    this.setZoom(landed, { about, to, instant: true });
  }

  /** Records what "fit" comes to, so the zoom shown and the steps from it are right. */
  setFitZoom(fit: number): void {
    if (Math.abs(fit - this.current.fitZoom) > 0.0005) this.patch({ fitZoom: fit });
  }

  /** The next zoom step above or below the one now. */
  stepZoom(direction: 1 | -1, basis = this.current.fitZoom): void {
    const now = this.current.zoom === "fit" ? basis : this.current.zoom;
    const next = direction > 0 ? ZOOM_STEPS.find((z) => z > now + 0.001) : [...ZOOM_STEPS].reverse().find((z) => z < now - 0.001);
    if (next) this.setZoom(next);
  }

  /** Opens the notes with the caret in them, or folds them to their line, and remembers which in this browser. */
  toggleNotes(): void {
    if (!notesShown(this.current)) {
      this.notesCaret = this.current.view === "edit";
      return this.showNotes();
    }
    saveNotesOpen(false);
    this.patch({ notesOpen: false, notesAsked: false });
  }

  /** Opens the notes, in a low window too, and leaves the keys where they are. */
  showNotes(): void {
    saveNotesOpen(true);
    this.patch({ notesOpen: true, notesAsked: true });
  }

  /** Whether the notes were opened to be written in; asked once, by the notes as they are drawn. */
  takeNotesCaret(): boolean {
    const caret = this.notesCaret;
    this.notesCaret = false;
    return caret;
  }

  toggleSnap(): void {
    this.patch({ snap: !this.current.snap });
  }

  /** Shows or hides the filmstrip. One that made way in a narrow window is shown again, in the place of what stands at the right. */
  toggleFilmstrip(): void {
    if (filmstripShown(this.current)) return this.patch({ filmstripOpen: false, filmstripAsked: false });
    this.patch({ filmstripOpen: true, filmstripAsked: true, ...(this.current.room.foldFilmstrip ? { panel: null, dock: null } : {}) });
  }

  /** Takes in what the size of the editor leaves room for. What was asked for in spite of it, as notes being written in are (`writing`), is forgotten once there is room. */
  setRoom(room: Room, writing = false): void {
    const now = this.current;
    const notesAsked = (now.notesAsked || writing) && room.foldNotes;
    const filmstripAsked = now.filmstripAsked && room.foldFilmstrip;
    const same = (Object.keys(room) as (keyof Room)[]).every((key) => room[key] === now.room[key]);
    if (!same || notesAsked !== now.notesAsked || filmstripAsked !== now.filmstripAsked) {
      this.patch({ room: same ? now.room : room, notesAsked, filmstripAsked, ...(filmstripAsked ? { panel: null, dock: null } : {}) });
    }
  }

  /** Opens or closes the images drawer; `open` says which, without it the drawer is switched. */
  toggleGallery(open?: boolean): void {
    this.patch({ galleryOpen: open ?? !this.current.galleryOpen, gallerySlot: null });
  }

  /** Opens the images drawer to choose a picture for the empty slot `id`; a drawer that was open already stays open afterwards. */
  openGalleryFor(id: string): void {
    this.patch({ galleryOpen: true, gallerySlot: this.current.galleryOpen && this.current.gallerySlot === null ? null : id });
  }

  setPaint(paint: PaintFormat | null): void {
    this.patch({ paint });
  }

  /** Keeps the format Copy format picked up, or lets it go with null. */
  setHeldFormat(heldFormat: PaintFormat | null): void {
    this.patch({ heldFormat });
  }

  openContextMenu(menu: ContextMenuState | null): void {
    this.patch({ contextMenu: menu });
  }

  /** Shows the slide on the canvas as it stands at a step (0 is how it appears); null shows it as it is styled again. */
  setPreviewStep(step: number | null): void {
    if (step !== this.current.previewStep) this.patch({ previewStep: step });
  }

  /** Records the text editor that has the caret (null when none has). */
  setText(text: TextHandle | null): void {
    if (text !== this.current.text) this.patch({ text });
  }

  /** Puts the editor over the whole window of the app, or back in its place. The workspace keeps the page and the host told (`watchFullScreen`). */
  setFullScreen(on: boolean): void {
    if (on !== this.current.fullScreen) this.patch({ fullScreen: on });
  }

  toggleFullScreen(): void {
    this.setFullScreen(!this.current.fullScreen);
  }

  /** Shows or hides the lint badges on the filmstrip's slides, and keeps the choice in this browser. */
  setLintBadges(on: boolean): void {
    if (on === this.current.lintBadges) return;
    writeFlag(LINT_BADGES_KEY, on);
    this.patch({ lintBadges: on });
  }

  toggleLintBadges(): void {
    this.setLintBadges(!this.current.lintBadges);
  }

  /** Says what New slide makes, and keeps the choice in this browser. */
  setNewSlides(mode: NewSlides): void {
    if (mode === this.current.newSlides) return;
    writeFlag(NEW_SLIDES_KEY, mode === "same");
    writeChoice(NEW_SLIDES_MODE_KEY, mode);
    this.patch({ newSlides: mode });
  }

  /** Opens the layout designer on the layout `name`, or closes it. */
  openLayoutDesign(name: string | null): void {
    this.patch({ layoutDesign: name, dialog: name === null ? null : "layout-design" });
  }

  /** Plays a transition once on the canvas, from the slide before the one shown (or from nothing on the first): a preview, which changes nothing in the deck. */
  playTransition(kind: TransitionKind, duration: number): void {
    this.patch({ transitionPreview: { id: (this.current.transitionPreview?.id ?? 0) + 1, kind, duration } });
  }

  /** The preview is over; the dialog that asked for it may stop showing the slide undimmed. */
  endTransitionPreview(): void {
    if (this.current.transitionPreview !== null) this.patch({ transitionPreview: null });
  }
}
