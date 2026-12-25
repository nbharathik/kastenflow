// Where the person wrote last: the page or file, and in a page the heading it
// was under and the first words of the line. Kept on this computer for each
// vault. What agents or a sync write is never among them, for only typing in
// this window is heard.

import { isPagePath } from "../../../../lib/vault/note-name";
import { nowAt } from "../../../workspace/drafts";
import { useWorkspace } from "../../../workspace/store";
import { noteAt } from "../../../workspace/tree";
import { keepHere, keptHere, vaultNow } from "./kept-by-vault";

const KEY = "kasten.last-places";
export const MOST_PLACES = 8;
/** The line is read once the typing rests. */
export const REST_MS = 600;
const MOST_WORDS = 80;
/** Where words are written, and not a box that filters or names something beside them. */
const WRITES = ".ProseMirror, .cm-content, .ks-editor [contenteditable='true'], .ks-notes-text, .kasten-board textarea, .kasten-board [contenteditable='true']";
/** What a tab shows, without the panels beside it. */
const TAB = ".kasten-pane [data-scroll-root]";
const HEADING = "h1, h2, h3, h4, h5, h6";

export interface LastPlace {
  path: string;
  /** The page's id, to find it where it was moved to. */
  id?: string;
  heading?: string;
  /** Which of several headings with that text, from 1. */
  nth?: number;
  words?: string;
  at: number;
}

const isPlace = (value: unknown): value is LastPlace => {
  const p = value as Partial<LastPlace> | null;
  const text = (v: unknown) => v === undefined || typeof v === "string";
  return typeof p === "object" && p !== null && typeof p.path === "string" && typeof p.at === "number" && text(p.id) && text(p.heading) && text(p.words) && (p.nth === undefined || typeof p.nth === "number");
};

/** The last places, newest first. */
export function lastPlaces(): LastPlace[] {
  const kept = keptHere(KEY);
  return Array.isArray(kept) ? kept.filter(isPlace).slice(0, MOST_PLACES) : [];
}

export function keepLastPlace(place: LastPlace): void {
  const rest = lastPlaces().filter((p) => p.path !== place.path && (!place.id || p.id !== place.id));
  keepHere(KEY, [place, ...rest].slice(0, MOST_PLACES));
}

const wordsOf = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
const headingIn = (block: Element): Element | null => (block.matches(HEADING) ? block : ([...block.querySelectorAll(HEADING)].at(-1) ?? null));

/** The heading that `node` stands under in the text `root`, and the first words of its line. */
export function spotIn(root: Element, node: Node | null): Pick<LastPlace, "heading" | "nth" | "words"> {
  let block: Element | null = node instanceof Element ? node : (node?.parentElement ?? null);
  if (!block || block === root || !root.contains(block)) return {};
  const line = block.closest("p, li, td, th, pre, blockquote") ?? block;
  while (block.parentElement && block.parentElement !== root) block = block.parentElement;
  const words = headingIn(block) ? "" : wordsOf(line).slice(0, MOST_WORDS);
  let above: Element | null = block;
  while (above && !headingIn(above)) above = above.previousElementSibling;
  const found = above && headingIn(above);
  const heading = found ? wordsOf(found) : "";
  const before = found && heading ? [...root.querySelectorAll(HEADING)].filter((h) => wordsOf(h) === heading) : [];
  return { ...(heading ? { heading, nth: before.indexOf(found!) + 1 } : {}), ...(words ? { words } : {}) };
}

/** Hears typing in the window's tabs; returns how to stop. */
export function hearWriting(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const note = (el: HTMLElement, path: string, vault: string | null) => {
    if (vaultNow() !== vault) return;
    const now = nowAt(path);
    const page = isPagePath(now);
    const id = page ? noteAt(useWorkspace.getState().notes, now)?.id : null;
    const root = page ? el.closest(".ProseMirror") : null;
    keepLastPlace({ path: now, ...(id ? { id } : {}), ...(root?.isConnected ? spotIn(root, document.getSelection()?.anchorNode ?? null) : {}), at: Date.now() });
  };
  const heard = (event: Event) => {
    const el = event.target;
    if (!(el instanceof HTMLElement) || !el.closest(WRITES) || !el.closest(TAB)) return;
    const { path } = useWorkspace.getState().place;
    if (!path) return;
    clearTimeout(timer);
    timer = setTimeout(note, REST_MS, el, path, vaultNow());
  };
  window.addEventListener("input", heard, true);
  return () => {
    window.removeEventListener("input", heard, true);
    clearTimeout(timer);
  };
}
