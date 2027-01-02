// The words the window state is told in: the views, panels and dialogs there are, what the state holds, and what a host may be asked to do.
// They are given out again by `ui-state.ts`, which is where the rest of the editor takes them from.

import type { ExportOptions, TransitionKind } from "@kasten-slides/wasm";
import type { ReactNode } from "react";

import type { AnimationsAs } from "../export/animation-pictures.ts";
import type { PngOptions } from "../export/png.ts";
import type { PrintOptions } from "../export/print.tsx";
import type { Room } from "./chrome/room.ts";
import type { MakeAsked } from "./make/kinds.ts";
import type { TextHandle } from "./text-handle.ts";
import type { IconName } from "./ui/Icon.tsx";

export type ViewMode = "edit" | "outline" | "grid";
/** What a new slide starts from: nothing on it, the layout of the slide shown, or the deck's own default layout. */
export type NewSlides = "blank" | "same" | "mine";
/** The panels at the right, in the order their menu has them. What each one draws is in `panels/registry.tsx`. */
export const PANEL_NAMES = ["format", "themes", "transitions", "steps", "comments", "access", "ideas", "history", "before"] as const;
export type PanelName = (typeof PANEL_NAMES)[number];
/** The wider column that takes turns with the panels: the assistant, or the notes the host keeps for the deck. */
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
  // Something new that is chosen, filled in and looked at before it goes on the slide: a chart, a table, a formula and the like (editor/make).
  | "make"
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
  // Sound for a slide, the deck's fonts, and the check of its spelling.
  | "audio"
  | "fonts"
  | "spelling"
  | "import-markdown"
  // Insert → Icon…: the bundled icons, found by name, put on the slide as small pictures; Tools → Brand kit…: the logo, colours and fonts decks start from.
  | "icons"
  | "brand"
  // Insert → Slide from another deck…: slides of every deck, found by their words; Tools → Make the deck match…: what steps out of the deck's look.
  | "reuse-slides"
  | "match-look"
  // What was taken from a page, old beside new, before it is brought up to date; and the same for the numbers of a chart.
  | "page-changes"
  | "chart-changes";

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
  /** The column that stands in the panel's place: at most one of the two is open. */
  readonly dock: DockName | null;
  readonly dialog: DialogName | null;
  /** "fit" follows the size of the window; a number is a fixed zoom (1 is 100%). */
  readonly zoom: "fit" | number;
  /** The zoom "fit" comes to at the size of the stage now, reported by the canvas. */
  readonly fitZoom: number;
  /** The person wants the notes open. A low window can still fold them: `notesShown` says what is seen. */
  readonly notesOpen: boolean;
  /** The notes were asked for in a window too low for them, so they are shown all the same. */
  readonly notesAsked: boolean;
  readonly snap: boolean;
  /** The person wants the filmstrip. A narrow window can still fold it: `filmstripShown` says what is seen. */
  readonly filmstripOpen: boolean;
  /** The filmstrip was asked for in a window too narrow for it, so it is shown all the same. */
  readonly filmstripAsked: boolean;
  /** What makes way for the slide while the editor is narrow or low (see `chrome/room.ts`). */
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
  /** What the window "Insert a …" makes (dialog `make`); null when it never was open. */
  readonly make: MakeAsked | null;
  /** The transition being previewed on the canvas, from the Transitions panel; null when none is. */
  readonly transitionPreview: TransitionPreview | null;
}

/** What a zoom asks of the canvas besides the number: which place in the window stays where it is. */
export interface ZoomIntent {
  about?: { x: number; y: number } | undefined;
  /** Where that place goes in the window, when it is carried as well as zoomed (the fingers of a pinch); `about` when left out. */
  to?: { x: number; y: number } | undefined;
}

/** What the host application gives the editor to call: present, export, and leaving. */
export interface EditorActions {
  /** Presents the deck from its first slide or the one shown; `view: "scroll"` is the whole deck as a page with its notes, `presenter` also opens the presenter's window. */
  present?(from: "start" | "current", options?: { view?: "slides" | "scroll"; presenter?: boolean; rehearse?: boolean; windowed?: boolean; show?: string }): void;
  /**
   * `notes`: whether the speaker notes go in the file; a web page has them only when asked, a PowerPoint file unless told not to.
   * `steps` is what a slide with steps becomes in PowerPoint, and `animations` what a living animation becomes there (a picture when left out).
   */
  exportAs?(format: "pptx" | "pdf" | "png" | "markdown" | "html", options?: { notes?: boolean; voice?: boolean; steps?: ExportOptions["steps"]; animations?: AnimationsAs; scope?: PngOptions["scope"]; includeHidden?: boolean; cutCropped?: boolean }): void;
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
