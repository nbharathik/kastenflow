// What makes way in a narrow editor. The slide is what is worked on, so with the side panel open and little room the filmstrip folds away
// first, and in a window narrower still the panel lies over the slide instead of squeezing it. Both come back by themselves: closing the
// panel or widening the window is enough.

import { type RefObject, useLayoutEffect } from "react";

import type { EditorUi } from "../ui-state.ts";
import { chromeOf } from "./chrome.ts";

/** The least room the slide is left with, in pixels, with its margins: words of a normal size can still be read and hit. */
export const LEAST_SLIDE = 420;

export interface Room {
  /** The filmstrip is not shown, though it is switched on. */
  foldFilmstrip: boolean;
  /** The panel lies over the slide. */
  panelOver: boolean;
}

/** What makes way when the body of the editor is `width` wide and the parts beside the slide take these widths (0 when closed). */
export function roomFor(width: number, panel: number, filmstrip: number, gallery = 0): Room {
  if (width <= 0 || panel === 0) return { foldFilmstrip: false, panelOver: false };
  const beside = width - panel - gallery;
  return { foldFilmstrip: filmstrip > 0 && beside - filmstrip < LEAST_SLIDE, panelOver: beside < LEAST_SLIDE };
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
      ui.setRoom(roomFor(node.clientWidth, panel ? chrome.state.panelWidth : 0, editing && filmstripOpen ? (ui.memory.filmstripWidth ?? FILMSTRIP) : 0, editing && galleryOpen ? (drawer?.offsetWidth ?? 0) : 0));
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
