// The editor's own state, the part that is about the window and not the deck:
// which view is shown, which panel is open, the zoom, dialogs, and the paint
// format in hand. Commands change it through these methods, so a menu, a key
// and a button all do the same thing.

import { ALL_ROOM, type Room } from "./chrome/room.ts";
import type { ExportOptions, TransitionKind } from "@kasten-slides/wasm";

import type { ReactNode } from "react";

import type { PngOptions } from "../export/png.ts";
import type { PrintOptions } from "../export/print.tsx";
import { ExportWatch } from "./exporting/watch.ts";
import type { IconName } from "./ui/Icon.tsx";
import { Areas } from "./select-all/areas.ts";
import type { TextHandle } from "./text-handle.ts";
import type { AnimationsAs } from "../export/animation-pictures.ts";
import { LINT_BADGES_KEY, NEW_SLIDES_KEY, NEW_SLIDES_MODE_KEY, readChoice, readFlag, writeChoice, writeFlag } from "./ui-prefs.ts";

export type ViewMode = "edit" | "outline" | "grid";
/** What a new slide starts from: nothing on it, the layout of the slide shown, or the deck's own default layout. */
export type NewSlides = "blank" | "same" | "mine";
const NEW_SLIDES_CHOICES = ["blank", "same", "mine"] as const;
export type PanelName = "format" | "themes" | "transitions" | "steps" | "comments" | "access" | "ideas" | "history";
/** The tall column at the right, beside the panel: the assistant, or the notes the host keeps for the deck. */
export type DockName = "ai" | "notes";
/** A menu opened by a right click, where it was pressed. */
export interface ContextMenuState {
  kind: "element" | "canvas" | "slide" | "cells" | "filmstrip" | "panel";
  x: number;
  y: number;
}

export type DialogName =
  // What the assistant changed of the design, before and after.
  | "design-review"
  | "find"
  | "layouts"
  | "theme"
  | "background"
  | "shortcuts"
  | "insert"
  // Insert → Emoji…: a searchable grid; the pick goes into the words being typed, or onto the slide as a text box.
  | "emoji"
  | "embed"
  | "video"
  | "table"
  | "link"
  // File → Export… and Print…: every kind of file, with a preview (editor/export-dialog opens it at a kind).
  | "export"
  // After a talk in which something was drawn: whether to keep it on the slides.
  | "keep-ink"
  | "about"
  | "import"
  | "lint"
  | "citation"
  | "page"
  // Insert → Page…: a page of the host on the slide, four ways.
  | "insert-page"
  | "insert-gallery"
  // The layouts and templates a person keeps (editor/layouts): saving a slide as a layout, managing the layouts, designing one, saving the deck's look and putting a template on it.
  | "layout-save"
  | "layouts-manage"
  | "layout-design"
  | "template-save"
  | "template-apply"
  // Layouts brought in from another deck, a check before presenting or exporting, and the rehearsals kept for the deck.
  | "import-layouts"
  | "preflight"
  | "rehearsals"
  | "voice"
  // The slides made from pages, looked at again after the pages changed.
  | "review-sources"
  // The keys of a show, as a card; the master of the deck (background, logo, graphics, numbers) in one place; slides made from Markdown.
  | "presenting"
  // The named subsets of the slides a deck can be shown as (Slideshow options).
  | "custom-shows"
  | "master"
  // The deck's saved versions: compare two, restore one as a new version.
  | "deck-history"
  // File → Scripts…: the scripts saved beside the deck, with their code, Run, and the design and resume notes.
  | "deck-scripts"
  // Insert → Code picture… and Edit code: the program kept inside a picture, its inputs, Run, and the library.
  | "code-picture"
  // Insert → Animation…: the living animations of the vault and the ready examples.
  | "animation"
  // An animation of what is picked, written by the assistant.
  | "animate-this"
  // Edit the code and Save as a film… of a picked animation.
  | "animation-code"
  | "animation-film"
  | "header-footer"
  | "guides"
  // Sound for a slide, Mermaid text drawn as shapes, the deck's fonts, and the check of its spelling.
  | "audio"
  | "mermaid"
  | "fonts"
  | "spelling"
  | "import-markdown"
  // Insert → Icon…: the bundled icons, found by name, put on the slide as small pictures; Tools → Brand kit…: the logo, colours and fonts decks start from.
  | "icons"
  | "brand";

/** A transition to play once on the canvas, as a preview. `id` counts them, so the same transition asked for again plays again. */
export interface TransitionPreview {
  id: number;
  kind: TransitionKind;
  /** Seconds. */
  duration: number;
}

/** Formatting picked up with the paint-format tool, to lay on the next thing clicked. */
export interface PaintFormat {
  run: {
    b?: boolean;
    i?: boolean;
    u?: boolean;
    s?: boolean;
    color?: string;
    /** The colour behind the words; null takes it away. */
    highlight?: string | null;
    size?: number;
    font?: string;
    /** Raised or lowered words; null puts them level. */
    script?: "super" | "sub" | null;
    smallCaps?: boolean;
    allCaps?: boolean;
    /** Extra space between letters in points; null takes it off. */
    spacing?: number | null;
  };
  /** How the paragraphs are set: what the source's paragraphs agree on. A null takes the setting off (the text style's own, or no list). */
  paragraph?: {
    align?: "left" | "center" | "right" | "justify";
    lineSpacing?: number | null;
    spaceBefore?: number | null;
    spaceAfter?: number | null;
    list?: "bullet" | "number" | null;
    listStyle?: string | null;
    bulletColor?: string | null;
    bulletSize?: number | null;
  };
  style?: Record<string, unknown>;
}

export interface UiState {
  readonly view: ViewMode;
  readonly panel: PanelName | null;
  /** The column at the right edge, from the top of the editor to the bottom; open beside a panel. */
  readonly dock: DockName | null;
  readonly dialog: DialogName | null;
  /** "fit" follows the size of the window; a number is a fixed zoom (1 is 100%). */
  readonly zoom: "fit" | number;
  /** The zoom "fit" comes to at the size of the stage now, reported by the canvas. */
  readonly fitZoom: number;
  readonly notesOpen: boolean;
  readonly snap: boolean;
  readonly filmstripOpen: boolean;
  /** What makes way for the slide while the editor is narrow (see `chrome/room.ts`). */
  readonly room: Room;
  /** The images drawer, beside the filmstrip. */
  readonly galleryOpen: boolean;
  /** The empty picture slot the drawer was opened to fill, after which it closes; null when it was opened for itself. */
  readonly gallerySlot: string | null;
  readonly paint: PaintFormat | null;
  /** The format picked up by Copy format (Ctrl+Alt+C), kept until something else is picked up, to be laid on what is selected (Ctrl+Alt+V). */
  readonly heldFormat: PaintFormat | null;
  /** The text editor with the caret, while a box is being edited. */
  readonly text: TextHandle | null;
  readonly contextMenu: ContextMenuState | null;
  /** The step of the slide shown on the canvas by the Steps panel or the step keys; null shows the slide as it is styled. */
  readonly previewStep: number | null;
  /** Counts the times the host's actions were replaced, so a region that shows them draws again. */
  readonly actionsRevision: number;
  /** The editor covers the whole window of the app, and nothing of the host's own chrome shows around it. Not part of the deck or the session. */
  readonly fullScreen: boolean;
  /** The filmstrip flags slides that have problems (View, Lint badges). Off unless the person turned it on; kept in this browser. */
  readonly lintBadges: boolean;
  /** What New slide makes: a blank slide, one on the layout of the slide shown, or one on the deck's own default layout. Kept in this browser. */
  readonly newSlides: NewSlides;
  /** The layout the designer is open on (dialog `layout-design`); null when none is. */
  readonly layoutDesign: string | null;
  /** The transition being previewed on the canvas, from the Transitions panel; null when none is. */
  readonly transitionPreview: TransitionPreview | null;
}

const INITIAL: UiState = {
  view: "edit",
  panel: null,
  dock: null,
  dialog: null,
  zoom: "fit",
  fitZoom: 1,
  notesOpen: true,
  snap: true,
  filmstripOpen: true,
  room: ALL_ROOM,
  galleryOpen: false,
  gallerySlot: null,
  paint: null,
  heldFormat: null,
  text: null,
  contextMenu: null,
  previewStep: null,
  actionsRevision: 0,
  fullScreen: false,
  lintBadges: false,
  newSlides: "blank",
  layoutDesign: null,
  transitionPreview: null,
};

export const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

/** What a zoom asks of the canvas besides the number: which place in the window stays where it is, and whether it glides. */
export interface ZoomIntent {
  about?: { x: number; y: number } | undefined;
  /** Where that place goes in the window, when it is carried as well as zoomed (the fingers of a pinch); `about` when left out. */
  to?: { x: number; y: number } | undefined;
  instant?: boolean;
}

/** What the host application gives the editor to call: present, export, and leaving. */
export interface EditorActions {
  /** Presents the deck from its first slide or the one shown; `view: "scroll"` is the whole deck as a page with its notes, `presenter` also opens the presenter's window. */
  present?(from: "start" | "current", options?: { view?: "slides" | "scroll"; presenter?: boolean; rehearse?: boolean; windowed?: boolean; show?: string }): void;
  /**
   * `notes`: whether the speaker notes go in the file; a web page has them only when asked, a PowerPoint file unless told not to.
   * `steps` is what a slide with steps becomes in PowerPoint, and `animations` what a living animation becomes there (a picture when left out).
   */
  exportAs?(format: "pptx" | "pdf" | "png" | "markdown" | "html", options?: { notes?: boolean; voice?: boolean; steps?: ExportOptions["steps"]; animations?: AnimationsAs }): void;
  /** Prints the deck (the browser's print dialog, where "Save as PDF" is a destination). */
  print?(options?: PrintOptions): void;
  /** Saves the deck as a PDF file: one slide to a page, edge to edge, or as handouts. */
  pdf?(options: PrintOptions): void;
  /** Saves slides as PNG pictures: one file, or a zip file of them. */
  png?(options: PngOptions): void;
  close?(): void;
  /**
   * Goes to the host's home for decks (a list of them), leaving this deck as it is. The title bar shows a Home button, and Alt+Home
   * does the same, only when the host gives this. It is not `close`: Back means the place the person came from, Home means the list.
   */
  home?(): void;
  /**
   * Opens the host's own place for the numbers and footers of every deck (in Kasten, the dialog that turns slide numbers off across the
   * vault). The Master dialog links to it, only when the host gives this: a deck holds no slide-number setting of its own.
   */
  slideNumbers?(): void;
  /** Opens the host's own list of keys, with the editor's on it. Without it the editor shows its own. */
  shortcuts?(): void;
  /**
   * The editor went into full screen (`on`) or came out: it covers the whole window of the app, with or without this. A host that
   * has more to do (a desktop shell taking its own window full screen) does it here. The browser's Fullscreen API is not used. A host
   * that sees the person leave full screen some other way calls `ui.setFullScreen(false)`.
   */
  fullScreen?(on: boolean): void | Promise<void>;
  /** The host's own rows for the File menu, about the deck's file as the host keeps it. Asked for each time the menu opens. */
  fileItems?(): { id: string; label: string; description?: string; icon?: IconName; run(): void }[];
  /** What the host shows after the deck's name in the title bar, such as a quiet mark. */
  titleMark?: ReactNode;
}

/** See `EditorUi.memory`. */
export interface UiMemory {
  filmstripWidth: number | null;
  filmstripScroll: number;
}

export class EditorUi {
  private current: UiState = {
    ...INITIAL,
    lintBadges: readFlag(LINT_BADGES_KEY, false),
    newSlides: readChoice(NEW_SLIDES_MODE_KEY, NEW_SLIDES_CHOICES, readFlag(NEW_SLIDES_KEY, false) ? "same" : "blank"),
  };
  private readonly listeners = new Set<() => void>();
  private hostActions: EditorActions = {};
  private zoomIntent: ZoomIntent = {};
  /** What made way for the slide in a small window and was opened by hand since. */
  private readonly byHand = new Set<"foldNotes" | "foldFilmstrip">();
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
    this.patch({ panel: this.current.panel === panel ? null : panel });
  }

  openPanel(panel: PanelName | null): void {
    this.patch({ panel });
  }

  /** Opens the column at the right on the assistant or the deck notes, or closes it with null. The panel stays as it is. */
  openDock(dock: DockName | null): void {
    if (dock !== this.current.dock) this.patch({ dock });
  }

  /** Opens the column on `dock`, or closes it if that is what it shows. */
  toggleDock(dock: DockName): void {
    this.patch({ dock: this.current.dock === dock ? null : dock });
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
    this.patch({ zoom: zoom === "fit" ? zoom : Math.min(Math.max(zoom, 0.1), 8) });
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

  /** Folds the notes away or opens them. Folded by a low window, they open and stay open until they are folded or the window has room. */
  toggleNotes(): void {
    if (this.current.notesOpen && this.takeByHand("foldNotes")) return;
    this.patch({ notesOpen: !this.current.notesOpen });
  }

  toggleSnap(): void {
    this.patch({ snap: !this.current.snap });
  }

  /** Shows or hides the filmstrip. One that made way for the panel in a narrow window is shown in the panel's place. */
  toggleFilmstrip(): void {
    if (this.current.filmstripOpen && this.current.room.foldFilmstrip && this.current.panel !== null) return this.openPanel(null);
    if (this.current.filmstripOpen && this.takeByHand("foldFilmstrip")) return;
    this.patch({ filmstripOpen: !this.current.filmstripOpen });
  }

  /** Opens a part that made way for the slide, or folds one that was opened like that. Answers whether it was either. */
  private takeByHand(part: "foldNotes" | "foldFilmstrip"): boolean {
    const opened = this.byHand.has(part);
    if (!opened && !this.current.room[part]) return false;
    if (opened) this.byHand.delete(part);
    else this.byHand.add(part);
    this.patch({ room: { ...this.current.room, [part]: opened } });
    return true;
  }

  /** What has to make way now. A part the person opened by hand in a small window stays, until there was room for it. */
  setRoom(asked: Room): void {
    for (const part of ["foldNotes", "foldFilmstrip"] as const) if (!asked[part]) this.byHand.delete(part);
    const strip = asked.foldFilmstrip && this.byHand.has("foldFilmstrip");
    // The filmstrip opened by hand is the slim one.
    const room: Room = { ...asked, foldNotes: asked.foldNotes && !this.byHand.has("foldNotes"), foldFilmstrip: asked.foldFilmstrip && !strip, slimFilmstrip: asked.slimFilmstrip || strip };
    const now = this.current.room;
    if ((Object.keys(room) as (keyof Room)[]).some((key) => room[key] !== now[key])) this.patch({ room });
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
