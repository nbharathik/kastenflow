// What makes way in a small editor. The slide is what is worked on, so it keeps most of the room: in a low window the notes fold to their
// line; in a narrow one the filmstrip gets slim, then folds away, and in a window narrower still the side panel lies over the slide instead
// of squeezing it. All of it comes back by itself when there is room again. What the person opens by hand meanwhile stays open.

import { type RefObject, useLayoutEffect } from "react";

import type { EditorUi } from "../ui-state.ts";
import { chromeOf } from "./chrome.ts";

/** The least width the slide is left with, in pixels, with its margins: words of a normal size can still be read and hit. */
export const LEAST_SLIDE = 420;
/** The least height it is left with over the open notes, with its margins. */
export const LEAST_SLIDE_HEIGHT = 220;
/** How wide a slim filmstrip is: a slide can still be told from the next. */
export const SLIM_FILMSTRIP = 124;
/** What the notes take at their usual height. Notes dragged taller do not fold for it: that height was asked for. */
const NOTES = 112;

export interface Room {
  /** The filmstrip is not shown, though it is switched on. */
  foldFilmstrip: boolean;
  /** The filmstrip is `SLIM_FILMSTRIP` wide, whatever width it was given. */
  slimFilmstrip: boolean;
  /** The panel lies over the slide. */
  panelOver: boolean;
  /** The notes are the one line that opens them, though they are switched on. */
  foldNotes: boolean;
}

/** Room for everything. */
export const ALL_ROOM: Room = { foldFilmstrip: false, slimFilmstrip: false, panelOver: false, foldNotes: false };

/** The body of the editor, and what the parts beside the slide would take of it (0 when closed). A size of 0 is one not known yet. */
export interface Sizes {
  width: number;
  height?: number;
  panel?: number;
  filmstrip?: number;
  gallery?: number;
}

/** What makes way in an editor of this size. */
export function roomFor({ width, height = 0, panel = 0, filmstrip = 0, gallery = 0 }: Sizes): Room {
  const foldNotes = height > 0 && height - NOTES < LEAST_SLIDE_HEIGHT;
  if (width <= 0) return { ...ALL_ROOM, foldNotes };
  const beside = width - panel - gallery;
  const foldFilmstrip = filmstrip > 0 && beside - Math.min(filmstrip, SLIM_FILMSTRIP) < LEAST_SLIDE;
  return {
    foldFilmstrip,
    slimFilmstrip: !foldFilmstrip && filmstrip > SLIM_FILMSTRIP && beside - filmstrip < LEAST_SLIDE,
    panelOver: panel > 0 && beside < LEAST_SLIDE,
    foldNotes,
  };
}

/** The usual width of the filmstrip, until it was made another. */
const FILMSTRIP = 208;

/** Keeps the window state's `room` in step with the size of the element, the panel and the filmstrip, and tells the styles how wide the panel is (`--ks-panel-width`), so a slide under it can be moved clear of it. */
export function useRoom(body: RefObject<HTMLElement | null>, ui: EditorUi): void {
  useLayoutEffect(() => {
    const node = body.current;
    if (!node) return;
    const chrome = chromeOf(ui);
    const measure = (): void => {
      const { panel, view, filmstripOpen, galleryOpen } = ui.state;
      const editing = view === "edit";
      node.style.setProperty("--ks-panel-width", `${panel ? Math.min(chrome.state.panelWidth, Math.max(node.clientWidth - 48, 0)) : 0}px`);
      const drawer = node.querySelector<HTMLElement>(".ks-gallery");
      ui.setRoom(
        roomFor({
          width: node.clientWidth,
          height: node.clientHeight,
          panel: panel ? chrome.state.panelWidth : 0,
          filmstrip: editing && filmstripOpen ? (ui.memory.filmstripWidth ?? FILMSTRIP) : 0,
          gallery: editing && galleryOpen ? (drawer?.offsetWidth ?? 0) : 0,
        }),
      );
    };
    measure();
    const stops = [ui.subscribe(measure), chrome.subscribe(measure)];
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    watch?.observe(node);
    return () => {
      stops.forEach((stop) => stop());
      watch?.disconnect();
    };
  }, [body, ui]);
}
