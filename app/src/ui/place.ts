// The keyboard's place: what has the focus, and where it goes back to when a
// menu or a dialog closes. What had it may be gone by then (a menu's entry, a
// row that was moved away) or hidden (a row's buttons, which show only while
// the row is in use), so a place also knows what is next to it: what opened
// the menu it was in, its row, the rows beside that one, and the list itself.

import { FOCUSABLE } from "./focus-trap";

/** Where the focus may go back to, the best first. */
export type Place = readonly HTMLElement[];

/** One of many like it: a row, a tab, a card in a list. `data-item` marks what has no such role, like a chip. */
const ITEM = 'li, tr, [role="row"], [role="option"], [role="treeitem"], [role="tab"], [data-row], [data-item]';
/** What takes the focus first in one of many: its title, or what `data-next` marks, so that a chip's × leads to the next ×. */
const FIRST = "[data-next], [data-row-title]";
/** Rows looked at on each side of one that is gone. */
const NEAR = 3;

/** What opened each menu, popup and dialog that is open now. */
const openers = new WeakMap<Element, Place>();

/** Where the caret was in a text, which starts at its beginning again when it is given the focus. */
const carets = new WeakMap<HTMLElement, Range>();

function keepCaret(el: HTMLElement): void {
  const selection = document.getSelection();
  if (el.isContentEditable && selection?.rangeCount && el.contains(selection.anchorNode)) carets.set(el, selection.getRangeAt(0).cloneRange());
}

function putCaretBack(el: HTMLElement, range: Range | undefined): void {
  if (!range || !el.contains(range.startContainer) || !el.contains(range.endContainer)) return;
  const selection = document.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** Whether nothing real has the focus: it falls to the page when what had it is taken away. */
export function focusIsLost(): boolean {
  const now = document.activeElement;
  return !now || now === document.body || now === document.documentElement || !now.isConnected;
}

/** Whether a view that begins in a field may take the focus as it opens. Not from the row of tabs: whoever goes along it with
 * the arrow keys passes through the view, and would be held in its field. */
export const startsInField = (): boolean => !document.activeElement?.closest('[role="tablist"]');

/** Gives `el` the focus; false when it cannot take it (gone, hidden, switched off). */
export function giveFocus(el: HTMLElement | null | undefined): boolean {
  if (!el?.isConnected || el === document.body || el.closest("[inert]")) return false;
  // Read first: whoever hears of the focus may note this place anew, with the caret at the start.
  const caret = carets.get(el);
  el.focus({ preventScroll: true });
  if (document.activeElement !== el) return false;
  putCaretBack(el, caret);
  return true;
}

/** Up to `NEAR` elements in one direction. */
function beside(item: Element, step: "nextElementSibling" | "previousElementSibling"): Element[] {
  const out: Element[] = [];
  for (let at = item[step]; at && out.length < NEAR; at = at[step]) out.push(at);
  return out;
}

/** The place `el` is in, to go back to later. Taken while it is still there. */
export function placeOf(el: Element | null | undefined): Place {
  if (!(el instanceof HTMLElement) || el === document.body || el === document.documentElement) return [];
  keepCaret(el);
  const out: Element[] = [el];
  for (let item = el.closest(ITEM); item; item = item.parentElement?.closest(ITEM) ?? null) {
    out.push(item, ...beside(item, "nextElementSibling"), ...beside(item, "previousElementSibling"));
    if (!item.parentElement?.closest(ITEM) && item.parentElement) out.push(item.parentElement);
  }
  // A list that has the keys itself and points at a row: its rows take no focus, and their buttons hide.
  const list = el.closest('[role="tree"], [role="grid"], [role="listbox"]');
  if (list) out.push(list);
  const view = el.closest("[data-scroll-root]");
  if (view) out.push(view);
  // What is in a menu or a dialog goes with it: back is then where that came from.
  const over = el.closest("[data-returns]");
  if (over) out.push(...(openers.get(over) ?? []));
  return out.filter((one): one is HTMLElement => one instanceof HTMLElement);
}

/** Notes what opened `over` (a menu, a dialog), for whatever is opened from inside it. */
export function openedFrom(over: HTMLElement, place: Place): void {
  over.dataset.returns = "";
  openers.set(over, place);
}

/** The tab in front of the pane in use, when `el` is in another pane. Giving a pane the focus makes it the one in use, so going
 * back to the pane a menu was opened in would undo what was chosen there: a page opened to the right, a tab sent across. */
function frontOfOtherPane(el: Element | undefined): HTMLElement | null {
  const own = el?.closest("[data-pane-id]");
  const used = own && document.querySelector("[data-pane-id].is-focused");
  return used && used !== own ? used.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') : null;
}

/** Gives the focus to the first of `place` that can take it, or to the first thing in it that can. */
export function returnTo(place: Place): boolean {
  if (giveFocus(place[0])) return true;
  const found = place.some((el) => {
    if (!el.isConnected) return false;
    if (giveFocus(el) || giveFocus(el.querySelector<HTMLElement>(FIRST))) return true;
    // A few tries: hidden buttons refuse, and a long list is not walked to its end.
    return [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].slice(0, 12).some(giveFocus);
  });
  // A row's own buttons show while the row has the focus: now the first choice may take it after all.
  if (found) giveFocus(place[0]);
  // What had it was in view; what is next to it may not be.
  if (found) document.activeElement?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  return found;
}

/** `returnTo` for a menu or a dialog that closes: when what was chosen in it brought another pane to the front, the focus goes along. */
export const returnFrom = (place: Place): boolean => giveFocus(frontOfOtherPane(place[0])) || returnTo(place);

/** Whether the focus is somewhere on purpose: not on the page, and not in `inside`, which is closing. */
export function focusMovedOn(inside: Element | null | undefined): boolean {
  return !focusIsLost() && !inside?.contains(document.activeElement);
}

/** Keeps the keyboard's place in lists: when the row with the focus goes (trashed, moved, renamed), the focus goes to the
 * row that took its place. Returns how to stop. */
export function keepPlaceInLists(root: Document = document): () => void {
  let place: Place = [];
  const watch = new MutationObserver(() => {
    if (place[0]?.isConnected || !focusIsLost()) return;
    const back = place;
    place = [];
    returnTo(back);
  });
  const onFocus = (event: FocusEvent) => {
    watch.disconnect();
    place = [];
    const el = event.target;
    // Text being written has lists of its own, and a menu goes back by itself.
    if (!(el instanceof HTMLElement) || el.isContentEditable || el.closest("[data-returns], [aria-modal]")) return;
    const item = el.closest(ITEM);
    if (!item?.parentElement) return;
    place = placeOf(el);
    watch.observe(item, { childList: true, subtree: true });
    for (let at: Element | null = item; at?.parentElement; at = at.parentElement.closest(ITEM)) watch.observe(at.parentElement, { childList: true });
  };
  root.addEventListener("focusin", onFocus);
  return () => {
    watch.disconnect();
    root.removeEventListener("focusin", onFocus);
  };
}
