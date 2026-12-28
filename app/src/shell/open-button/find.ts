// What can be opened under the pointer or the keyboard focus: anything that
// says so (`data-opens`, from openMenuHandlers), a link to a page in a page's
// text, and a row of any list whose id is a page's path. Not in the sidebar,
// whose rows have it in their menu.

import { usePeek } from "../../features/peek/store";
import { useWorkspace } from "../../features/workspace/store";
import { noteAt } from "../../features/workspace/tree";
import { FOCUSABLE } from "../../ui/focus-trap";

export interface Thing {
  el: HTMLElement;
  /** The vault path of what it opens. */
  path: string;
}

/** A link in a page's text (editor/blocks/wikilink-view.ts says where it goes). */
export const TEXT_LINK = ".kasten-mention[data-link-path]";
const THINGS = `[data-opens], ${TEXT_LINK}, [data-row]`;

/** What floats over the window. A peek is one too, but it holds a page with links of its own. */
const OVER = '[role="menu"], [role="listbox"], [role="dialog"], [role="alertdialog"], .kasten-popup, .kasten-peek-head';
/** Cards to pick from are a list box too, and it stands in its view rather than over it. */
const inView = (over: Element) => over.matches('[role="listbox"]') && over.closest(".kasten-pane") !== null && over.closest(".kasten-popup, [role='dialog']") === null;
const isPeek = (over: Element) => over.matches(".kasten-peek-side, .kasten-peek-center") || over.querySelector(":scope > .kasten-peek-head") !== null;

/** What `el` opens, as it says now. */
export function pathOfThing(el: HTMLElement): string | null {
  const { opens, linkPath, rowPath, row } = el.dataset;
  if (opens) return opens;
  if (el.matches(TEXT_LINK)) return el.closest(".kasten-embed") ? null : linkPath || null;
  if (rowPath) return rowPath;
  return row && noteAt(useWorkspace.getState().notes, row) ? row : null;
}

/** The thing to open that `target` is in, if a button on it helps. */
export function findThing(target: EventTarget | null): Thing | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest<HTMLElement>(THINGS);
  if (!el || el.closest(".side")) return null;
  const path = pathOfThing(el);
  if (!path || usePeek.getState().peek?.path === path) return null;
  const over = el.closest(OVER);
  if (over && !isPeek(over) && !inView(over)) return null;
  // The rows of a tag's table, list and cards have an Open button of their own.
  if (el.querySelector(".kasten-table-open, [data-beside]")) return null;
  return { el, path };
}

/** The thing that has the keyboard focus. Only for the thing itself or its first control, so that its other buttons bring no more stops;
 * a list that moves through its rows with the arrows opens them beside with Space. `byKeys`: the keyboard is moving it now, whatever put it there. */
export function focusedThing(target: EventTarget | null, byKeys = false): Thing | null {
  if (!(target instanceof HTMLElement) || !(byKeys || target.matches(":focus-visible")) || target.matches("input, textarea, select, [contenteditable='true']")) return null;
  const thing = findThing(target);
  if (!thing || target.closest("[data-list-keys]")) return null;
  return thing.el === target || (!thing.el.matches(FOCUSABLE) && thing.el.querySelector(FOCUSABLE) === target) ? thing : null;
}
