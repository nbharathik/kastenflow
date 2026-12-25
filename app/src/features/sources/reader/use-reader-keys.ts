// The reader's keys, heard while the reader's pane has the focus and nothing
// is typed: finding, zooming, the next page and highlight, selecting without
// a pointer, and the way back after a jump. Scrolling by Space, Page Down and
// the arrows is the browser's own, once the pages have the focus.

import { useEffect, useRef, type RefObject } from "react";

import { inFocusedPane, modalOpen, typingIn } from "../../../lib/keys";
import { usePrefs } from "../../workspace/prefs";

export interface ReaderActions {
  find(): void;
  zoom(step: 1 | -1 | 0): void;
  turn(by: 1 | -1): void;
  /** To the next or the last highlight in reading order. */
  mark(by: 1 | -1): void;
  /** Opens the highlight the keys are on; false when they are on none. */
  open(): boolean;
  /** Starts selecting by keys. */
  select(): void;
  /** An arrow while text is selected by keys; false when none is. */
  arrow(key: string, grow: boolean): boolean;
  /** Back to where the last jump began; false when there was none. */
  back(): boolean;
  /** Lets go of one thing; false when nothing is held. */
  escape(): boolean;
  toggleList(): void;
  toggleContents(): void;
}

const CONTROL = "button, a, [role='row'], [role='option'], [role='tab'], [role='listbox'], [role='grid']";

export function useReaderKeys(root: RefObject<HTMLElement | null>, scroller: RefObject<HTMLElement | null>, actions: ReaderActions): void {
  const latest = useRef(actions);
  latest.current = actions;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const el = root.current;
      const target = event.target as HTMLElement | null;
      if (!el || event.defaultPrevented || event.isComposing || modalOpen() || typingIn(target) || !inFocusedPane(el)) return;
      // The pane's row has the reader's buttons: with the focus on one, its keys still work.
      const inside = target ? (el.closest(".kasten-pane") ?? el).contains(target) : false;
      if (!inside && target !== document.body) return;
      const on = latest.current;
      if (take(event, on, inside && Boolean(target?.closest(CONTROL)), usePrefs.getState().singleKeys)) return event.preventDefault();
      // Nothing has the focus: the pages take it, and the key is theirs.
      const pages = scroller.current;
      const ends = event.key === "Home" || event.key === "End";
      // A browser glides to the ends of a long PDF, and stops on the way when the pages' sizes come in.
      // The body, or what is round the pages (a pane that was just gone to).
      const around = target !== pages && target?.contains(pages);
      if (!(around || (ends && target === pages)) || !pages || event.ctrlKey || event.metaKey || event.altKey) return;
      const far = { PageDown: 0.9, " ": event.shiftKey ? -0.9 : 0.9, PageUp: -0.9, ArrowDown: 0.06, ArrowUp: -0.06, Home: -Infinity, End: Infinity }[event.key];
      if (far === undefined) return;
      event.preventDefault();
      pages.focus({ preventScroll: true });
      pages.scrollTop = far === Infinity ? pages.scrollHeight : far === -Infinity ? 0 : pages.scrollTop + far * pages.clientHeight;
    };
    // Before the window's own shortcuts: in a PDF, Ctrl+Plus makes its pages larger.
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [root, scroller]);
}

/** What a key does; false when it is not the reader's. */
function take(event: KeyboardEvent, on: ReaderActions, onControl: boolean, letters: boolean): boolean {
  const { key } = event;
  const run = (what: () => void) => (what(), true);
  if (event.ctrlKey || event.metaKey) {
    if (event.altKey || (event.shiftKey && key !== "+")) return false;
    if (key.toLowerCase() === "f") return run(on.find);
    if (key === "+" || key === "=") return run(() => on.zoom(1));
    if (key === "-") return run(() => on.zoom(-1));
    if (key === "0") return run(() => on.zoom(0));
    return false;
  }
  if (event.altKey) return key === "ArrowLeft" && on.back();
  if (key === "Escape") return on.escape();
  if (key.startsWith("Arrow") && !onControl) {
    if (on.arrow(key, event.shiftKey)) return true;
    if (event.shiftKey) return false;
    if (key === "ArrowRight") return run(() => on.turn(1));
    if (key === "ArrowLeft") return run(() => on.turn(-1));
    return false;
  }
  if (key === "Enter") return !onControl && on.open();
  if (!letters) return false;
  if (key === "/") return run(on.find);
  if (key === "+" || key === "=") return run(() => on.zoom(1));
  if (key === "-") return run(() => on.zoom(-1));
  if (key === "0") return run(() => on.zoom(0));
  switch (key.toLowerCase()) {
    case "n":
      return run(() => on.mark(event.shiftKey ? -1 : 1));
    case "v":
      return run(on.select);
    case "h":
      return run(on.toggleList);
    case "o":
      return run(on.toggleContents);
    default:
      return false;
  }
}
