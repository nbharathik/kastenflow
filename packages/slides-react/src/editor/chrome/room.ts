// What makes way in a narrow or low editor. The slide is what is worked on, so it keeps at least half the room: in a low window the notes
// fold to their line; in a narrow one the filmstrip gets narrower, then folds away, and narrower still what is open at the right lies over
// the slide instead of squeezing it. All of it comes back by itself: closing the panel or making the window larger is enough. What was
// folded can still be asked for, and is then shown until it is put away or there is room again.

import { type RefObject, useLayoutEffect } from "react";

import { FILMSTRIP_MAX, FILMSTRIP_MIN, FILMSTRIP_W } from "../filmstrip/model.ts";
import { FILMSTRIP_WIDTH_KEY, readNumber } from "../ui-prefs.ts";
import type { EditorUi, UiState } from "../ui-state.ts";
import { chromeOf } from "./chrome.ts";

/** The least room the slide is left with, in pixels, with its margins: words of a normal size can still be read and hit. */
export const LEAST_SLIDE = 400;
/** In a window up to twice this wide the slide keeps half; in a wider one this is enough, and the person's own widths stand. */
const ENOUGH_SLIDE = 500;
/** The notes are open beside a slide only in a body at least this high; they never take more than half of it (`notes.css`). */
export const LOW = 360;
/** The filmstrip while it is narrowed: its slides can still be told apart. */
export const NARROW_FILMSTRIP = 128;
/** The edge that brings a folded filmstrip back (`ShowFilmstrip`). */
export const FOLDED_FILMSTRIP = 24;
/** Lying over the slide, the panel covers no more than half of it, or this much where half is too little to use. */
const LEAST_PANEL = 264;

export interface Room {
  /** The notes are only their line, though they are switched on. */
  readonly foldNotes: boolean;
  /** How wide the filmstrip is to be instead of the person's own width; null when that has room. */
  readonly filmstripWidth: number | null;
  /** The filmstrip is not shown, though it is switched on. */
  readonly foldFilmstrip: boolean;
  /** The panel lies over the slide. */
  readonly panelOver: boolean;
}

/** Room for everything. */
export const ALL_ROOM: Room = { foldNotes: false, filmstripWidth: null, foldFilmstrip: false, panelOver: false };

/** The size of the editor under its bars, and what the parts beside the slide would take of its width (0 for one that is closed). */
export interface Wanted {
  width: number;
  height: number;
  /** The panel, or the column in its place. */
  panel?: number;
  filmstrip?: number;
  gallery?: number;
}

/** What makes way so that the slide keeps its room. */
export function roomFor({ width, height, panel = 0, filmstrip = 0, gallery = 0 }: Wanted): Room {
  const foldNotes = height > 0 && height < LOW;
  if (width <= 0) return { ...ALL_ROOM, foldNotes };
  const least = Math.max(LEAST_SLIDE, Math.min(width / 2, ENOUGH_SLIDE));
  const beside = width - panel - gallery;
  if (filmstrip === 0 || beside - filmstrip >= least) return { foldNotes, filmstripWidth: null, foldFilmstrip: false, panelOver: panel > 0 && beside < least };
  const narrow = Math.min(filmstrip, NARROW_FILMSTRIP);
  const foldFilmstrip = beside - narrow < least;
  return { foldNotes, filmstripWidth: narrow, foldFilmstrip, panelOver: panel > 0 && foldFilmstrip && beside - FOLDED_FILMSTRIP < least };
}

/** How much of a body this wide a panel lying over the slide may cover. */
export const mostOver = (width: number): number => Math.max(width / 2, Math.min(LEAST_PANEL, width - 48));

type Shown<K extends keyof UiState> = Pick<UiState, K | "room">;

/** Whether the notes are open now: wanted, and with room for them or asked for all the same. */
export const notesShown = (ui: Shown<"notesOpen" | "notesAsked">): boolean => ui.notesOpen && (!ui.room.foldNotes || ui.notesAsked);

/** Whether the filmstrip is shown now. */
export const filmstripShown = (ui: Shown<"filmstripOpen" | "filmstripAsked">): boolean => ui.filmstripOpen && (!ui.room.foldFilmstrip || ui.filmstripAsked);

/**
 * Keeps the window state's `room` in step with the size of the element and what is open in it, and tells the styles how wide the panel is
 * (`--ks-panel-width`) and may be while it lies over (`--ks-panel-most`), so a slide under it can be moved clear of it.
 */
export function useRoom(body: RefObject<HTMLElement | null>, ui: EditorUi): void {
  useLayoutEffect(() => {
    const node = body.current;
    if (!node) return;
    const chrome = chromeOf(ui);
    const measure = (): void => {
      const { panel, dock, view, filmstripOpen, galleryOpen } = ui.state;
      const width = node.clientWidth;
      const height = node.clientHeight;
      const editing = view === "edit";
      const side = panel !== null ? chrome.state.panelWidth : dock !== null ? chrome.state.dockWidth : 0;
      const strip = ui.memory.filmstripWidth ?? readNumber(FILMSTRIP_WIDTH_KEY, FILMSTRIP_W, FILMSTRIP_MIN, FILMSTRIP_MAX);
      const drawer = node.querySelector<HTMLElement>(".ks-gallery");
      const most = mostOver(width);
      node.style.setProperty("--ks-panel-width", `${Math.min(side, most)}px`);
      node.style.setProperty("--ks-panel-most", `${most}px`);
      const room = roomFor({ width, height, panel: side, filmstrip: editing && filmstripOpen ? strip : 0, gallery: editing && galleryOpen ? (drawer?.offsetWidth ?? 0) : 0 });
      // Notes that are being written in stay, however low the window gets.
      ui.setRoom(room, node.querySelector(".ks-notes")?.contains(document.activeElement));
    };
    measure();
    const stops = [ui.subscribe(measure), ui.subscribeMemory(measure), chrome.subscribe(measure)];
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    watch?.observe(node);
    return () => {
      stops.forEach((stop) => stop());
      watch?.disconnect();
    };
  }, [body, ui]);
}
