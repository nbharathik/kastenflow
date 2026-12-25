// A link to a day (`[[2027-01-01]]`) reads as a date: "Today", "Fri, Jan 1".
// The day needs no page. A click, or Enter on a picked one, opens a small
// calendar on it (date-calendar.tsx, loaded then); the file keeps the link as
// it is written until another day is picked. at-dates.ts draws `@2027-01-01`,
// which stays plain text, the same way.

import { NodeSelection, type Command } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { isDay, linkWords, longDay } from "../../../../lib/dates";
import { findLink, foundPage, parseWikiTarget, retarget, type LinkHow, type LinkProvider } from "../links";
import { el } from "../ui/dom";

/** Sent to the drawing of a day to open its calendar. */
const OPEN_DAY = "kasten-open-day";

/** The day a link is, as a date to show and change; null for one to a page, or to a place on a day's page. */
export function dayOfLink(value: string): string | null {
  const { title, heading } = parseWikiTarget(value);
  return !heading && isDay(title) ? title : null;
}

/** Draws `day` into `dom`: its words, or `alias`, and the whole date for the pointer and for screen readers. */
export function drawDay(dom: HTMLElement, day: string, alias = ""): void {
  const words = linkWords(day, alias);
  const full = longDay(day);
  dom.className = "kasten-mention is-day";
  dom.title = full;
  dom.setAttribute("role", "button");
  dom.setAttribute("aria-haspopup", "dialog");
  dom.setAttribute("aria-label", `${words}, ${full}`);
  dom.replaceChildren(el("span", "kasten-mention-title", { textContent: words }));
}

/** Takes away what only a day has, from a mention that now shows something else. */
export function undrawDay(dom: HTMLElement): void {
  for (const name of ["role", "aria-haspopup", "aria-label", "aria-expanded"]) dom.removeAttribute(name);
}

/** Opens the journal on `day`: its page where there is one, else the blank day. Nothing is written. */
export function goToDay(links: LinkProvider, day: string, how: LinkHow): void {
  links.open(foundPage(findLink(links, day))?.path ?? day, how);
}

/** Makes the link at `pos` name `next`, if it still is `value`: one change, so one undo. Its own words stay. */
export function redateLink(view: EditorView, pos: number | undefined, value: string, next: string): void {
  const node = pos === undefined ? null : view.state.doc.nodeAt(pos);
  if (pos === undefined || node?.type.name !== "wiki_link" || node.attrs.value !== value) return;
  const picked = view.state.selection instanceof NodeSelection && view.state.selection.from === pos;
  const tr = view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, value: retarget(value, next) });
  view.dispatch(picked ? tr.setSelection(NodeSelection.create(tr.doc, pos)) : tr);
}

export interface DayActs {
  /** Another day was picked. */
  pick(day: string): void;
  /** Opens the day itself. */
  open(how: LinkHow): void;
  /** Gives the keyboard back to the text. */
  focus(): void;
}

/** The one calendar open over a page's text. */
let shown: { dom: HTMLElement; close(): void } | null = null;

/** Closes the calendar if it is open on `dom`, or on a day in it. */
export function closeCalendar(dom: HTMLElement): void {
  if (shown && dom.contains(shown.dom)) shown.close();
}

/** Opens a calendar on the mention `dom` with `day` marked; closes the one that is open there. */
export function toggleCalendar(dom: HTMLElement, day: string, acts: DayActs): void {
  const again = shown?.dom === dom;
  shown?.close();
  if (again) return;
  let unmount: (() => void) | null = null;
  const mine = {
    dom,
    close: () => {
      if (shown !== mine) return;
      shown = null;
      dom.removeAttribute("aria-expanded");
      unmount?.();
    },
  };
  shown = mine;
  dom.setAttribute("aria-expanded", "true");
  import("./date-calendar").then(
    ({ mountCalendar }) => {
      if (shown !== mine) return;
      // The page was left while the calendar loaded.
      if (!dom.isConnected) return mine.close();
      unmount = mountCalendar({
        anchor: dom,
        day,
        onPick: (next) => {
          mine.close();
          if (next !== day) acts.pick(next);
          acts.focus();
        },
        onOpen: (how) => {
          mine.close();
          acts.open(how);
        },
        onClose: (back) => {
          mine.close();
          if (back) acts.focus();
        },
      });
    },
    // Its code could not be loaded: the day can still be opened with Ctrl and a click.
    () => mine.close(),
  );
}

/** Listens for Enter on a picked mention (`openPickedDay`). */
export const onOpenDay = (dom: HTMLElement, run: () => void): void => dom.addEventListener(OPEN_DAY, run);

/** Enter on a picked day opens its calendar. */
export const openPickedDay: Command = (state, dispatch, view) => {
  const { selection } = state;
  if (!view || !(selection instanceof NodeSelection) || selection.node.type.name !== "wiki_link") return false;
  if (selection.node.attrs.embed || !dayOfLink(String(selection.node.attrs.value))) return false;
  if (dispatch) view.nodeDOM(selection.from)?.dispatchEvent(new Event(OPEN_DAY));
  return true;
};
