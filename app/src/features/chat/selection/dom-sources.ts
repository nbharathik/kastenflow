// The selection sources the app has itself, read from the document: the page
// editor, the PDF reader and a slide's open text box. Each answers only when
// the selection sits in its own editor in the focused pane; a tab kept ready
// out of sight (display none) is skipped (shell/visible-dom.ts).

import { inFocusedPane } from "../../../lib/keys";
import { isShown } from "../../../shell/visible-dom";
import { selectedText } from "../../sources/pdf/selection";
import { sourceTitle, useSources } from "../../sources/store";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { activePath, activePlace } from "../open-pages";
import { registerSelectionSource, type SelectionSnapshot } from "./sources";

const elementOf = (node: Node | null): Element | null => (node instanceof Element ? node : (node?.parentElement ?? null));

/** Where a selection starts and what it says; no words for a caret. */
export interface Spot {
  node: Node | null;
  text: string;
}

/** The document's selection now. */
function spotNow(): Spot | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  return { node: selection.anchorNode, text: selection.isCollapsed ? "" : selection.toString() };
}

/** The element matching `selector` that holds the start of the selection, when it is shown. */
function holder(spot: Spot, selector: string): HTMLElement | null {
  const found = elementOf(spot.node)?.closest<HTMLElement>(selector) ?? null;
  return found && isShown(found) ? found : null;
}

const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "") || path;

/** The top-level block of the page that holds `from`. */
function blockAround(from: Element, editor: Element): Element | null {
  const root = editor.querySelector(".ProseMirror");
  let block: Element | null = from;
  while (block && block.parentElement !== root) block = block.parentElement;
  return block;
}

/** The heading above the selection in a page: the nearest earlier block that is one. */
function headingAbove(from: Element, editor: Element): string | undefined {
  for (let b = blockAround(from, editor); b; b = b.previousElementSibling) {
    if (/^H[1-6]$/.test(b.tagName)) return b.textContent?.trim() || undefined;
  }
  return undefined;
}

/** The page editor a spot is in, its file and its name. */
function pageOf(spot: Spot): { editor: HTMLElement; path: string; title: string } | null {
  const editor = holder(spot, ".kasten-page-editor");
  // Only the page in the focused pane, or the only pane: the path is the active tab's.
  if (!editor || !editor.closest(".kasten-pane") || !inFocusedPane(editor)) return null;
  const path = activePath();
  if (!path) return null;
  const note = noteAt(useWorkspace.getState().notes, path);
  return { editor, path, title: note ? titleOf(note) : baseName(path) };
}

/** The top-level block of the page with the cursor, and its words. */
export function blockOf(spot: Spot | null = spotNow()): { element: Element; snapshot: SelectionSnapshot } | null {
  const page = spot && pageOf(spot);
  const element = page && blockAround(elementOf(spot.node) ?? page.editor, page.editor);
  if (!element) return null;
  const heading = headingAbove(element, page.editor);
  return { element, snapshot: { source: { kind: "page", path: page.path }, text: element.textContent ?? "", ...(heading ? { heading } : {}), title: page.title } };
}

function pageSelection(spot = spotNow()): SelectionSnapshot | null {
  const page = spot?.text ? pageOf(spot) : null;
  if (!spot || !page) return null;
  const heading = headingAbove(elementOf(spot.node) ?? page.editor, page.editor);
  return { source: { kind: "page", path: page.path }, text: spot.text, ...(heading ? { heading } : {}), title: page.title };
}

function pdfSelection(spot = spotNow()): SelectionSnapshot | null {
  if (!spot?.text) return null;
  const page = holder(spot, ".kasten-reader .kasten-pdf-page");
  const place = activePlace();
  if (!page || place?.view !== "highlights" || !place.path) return null;
  // The words as they are read: lines joined by a space, a word split at a line's end whole again.
  const range = window.getSelection()?.rangeCount ? window.getSelection()!.getRangeAt(0) : null;
  const words = range && !range.collapsed && range.intersectsNode(page) ? selectedText(range, page.parentElement!) : "";
  return { source: { kind: "pdf", path: place.path, id: page.dataset.page }, text: words || spot.text, title: sourceTitle(useSources.getState().list, place.path) };
}

function slideSelection(spot = spotNow()): SelectionSnapshot | null {
  if (!spot?.text) return null;
  const box = holder(spot, ".ks-text-layer[data-editing]");
  const place = activePlace();
  if (!box || place?.view !== "slides" || !place.path) return null;
  // The stage the box is on says which slide it is (the Slides editor sets `data-slide-number`, counting from 1).
  const number = Number(box.closest<HTMLElement>("[data-slide-number]")?.dataset.slideNumber);
  const where = Number.isInteger(number) && number > 0 ? number : null;
  const deck = baseName(place.path);
  return {
    source: { kind: "slide", path: place.path, id: box.dataset.editing },
    text: spot.text,
    ...(where ? { heading: `Slide ${where}` } : {}),
    title: where ? `${deck}, slide ${where}` : deck,
  };
}

/** What a selection that is over now said, by where it was: the cursor may have gone on to the chat's box before the chat was there. */
export const selectionAt = (spot: Spot): SelectionSnapshot | null => slideSelection(spot) ?? pdfSelection(spot) ?? pageSelection(spot);

let registered = false;

/** Registers the page, PDF and slide sources once. */
export function registerBuiltinSources(): void {
  if (registered) return;
  registered = true;
  registerSelectionSource("page", () => pageSelection());
  registerSelectionSource("pdf", () => pdfSelection());
  registerSelectionSource("slide", () => slideSelection());
}
