// Opening a page at a spot: a link to one of its headings, or some words (a
// to-do, a search result), which light up for a moment. The find bar stays
// shut: it is for who asks to find. The page takes the jump once its editor
// is ready, whether it opens now or is open already.

import { useEffect, useRef, type RefObject } from "react";
import { create } from "zustand";

import type { PageEditorHandle } from "../../pages/editor/PageEditor";
import { useWorkspace, type OpenHow } from "../store";

export interface Jump {
  path: string;
  /** A heading's text, or a block's name with its `^`, to scroll to. */
  heading?: string;
  /** Which of several headings with that text, from 1; the first by default. */
  nth?: number;
  /** Words to go to: the first of these the page holds. */
  find?: string[];
  /** Where to put the caret, which takes the focus. */
  caret?: number;
  /** Puts the cursor in the text, for a page just made with its title. */
  write?: boolean;
  /** The sentence that was found: the words are marked in it, not where they first stand. */
  near?: string;
  /** The words stay lit, and the focus stays where it is: for a page read beside a list. */
  quiet?: boolean;
  /** The person is in the find bar of another page: it goes on in this one. */
  bar?: boolean;
  /** When it was asked for; a jump left waiting goes stale. */
  at: number;
}

const STALE_MS = 10_000;

export const usePageJump = create<{ jump: Jump | null }>(() => ({ jump: null }));

/** Opens the page at `path` and goes to the heading, or to the words. */
export function openAt(path: string, spot: Pick<Jump, "heading" | "nth" | "find" | "near" | "quiet" | "bar" | "write">, how?: OpenHow): void {
  usePageJump.setState({ jump: { path, ...spot, at: Date.now() } });
  useWorkspace.getState().openPath(path, how);
}

/** Has `open` show the page at `path`, and puts the caret back at `caret` in it. */
export function openAtCaret(path: string, caret: number, open: () => void): void {
  usePageJump.setState({ jump: { path, caret, at: Date.now() } });
  open();
}

/** Scrolls the caret into sight, to the middle, when it is not in it. */
function showCaret(): void {
  const node = document.getSelection()?.anchorNode;
  const el = node instanceof Element ? node : node?.parentElement;
  const box = el?.closest(".kasten-page-main, [data-scroll-root]")?.getBoundingClientRect();
  if (!el || !box) return;
  const at = el.getBoundingClientRect();
  if (at.top < box.top || at.bottom > box.bottom) el.scrollIntoView?.({ block: "center" });
}

const HOLD_MS = 3000;
const STOPS = ["wheel", "pointerdown", "keydown", "touchstart"] as const;

/** Keeps what was jumped to where it is while what stands above the page's text (a project's sections) is still
 * arriving: until it is still, or the person does something. */
export function holdPlace(body: HTMLElement | null): () => void {
  const scroller = body?.closest<HTMLElement>(".kasten-page-main");
  if (!body || !scroller || typeof ResizeObserver === "undefined") return () => {};
  let top = body.offsetTop;
  // The browser's own correction, where it has one, would be added to this one.
  const own = scroller.style.overflowAnchor;
  scroller.style.overflowAnchor = "none";
  const follow = new ResizeObserver(() => {
    const now = body.offsetTop;
    // At its very top the page has not gone anywhere yet.
    if (now !== top && scroller.scrollTop > 0) scroller.scrollTop += now - top;
    top = now;
  });
  for (const child of scroller.children) if (child !== body) follow.observe(child);
  const stop = () => {
    clearTimeout(timer);
    follow.disconnect();
    scroller.style.overflowAnchor = own;
    for (const event of STOPS) window.removeEventListener(event, stop, true);
  };
  const timer = setTimeout(stop, HOLD_MS);
  for (const event of STOPS) window.addEventListener(event, stop, true);
  return stop;
}

/** Takes a jump meant for the page at `path` once `editor` is ready;
 * `ready` changes each time a new editor is. */
export function usePageJumps(path: string, editor: RefObject<PageEditorHandle | null>, ready: number, body?: RefObject<HTMLElement | null>): void {
  const letGo = useRef<(() => void) | null>(null);
  useEffect(() => () => letGo.current?.(), []);
  const jump = usePageJump((s) => (s.jump?.path === path ? s.jump : null));
  useEffect(() => {
    const handle = editor.current;
    if (!jump || !handle) return;
    usePageJump.setState({ jump: null });
    if (Date.now() - jump.at > STALE_MS) return;
    if (jump.caret !== undefined) {
      handle.placeCaret(jump.caret, true);
      showCaret();
    } else if (jump.heading?.startsWith("^")) {
      if (!handle.showBlock(jump.heading)) useWorkspace.getState().toast("The block this link goes to is no longer on this page");
    } else if (jump.heading) handle.showHeading(jump.heading, jump.nth);
    else if (jump.find?.length) handle.find(jump.find, jump);
    else if (jump.write) handle.focusStart(true);
    letGo.current?.();
    letGo.current = holdPlace(body?.current ?? null);
  }, [jump, ready, editor, body]);
}

/** The words a search asked for, to mark in the page: the phrase, then
 * each word, longest first, leaving out filters such as `tag:travel`. */
export function searchedWords(query: string): string[] {
  const words = query
    .split(/\s+/)
    .map((w) => w.replace(/^["'(]+|["')*]+$/g, ""))
    .filter((w) => w && !/^-|^[a-z]+:/i.test(w) && !/^(AND|OR|NOT)$/.test(w));
  const phrase = words.join(" ");
  const single = [...new Set(words)].filter((w) => w.length > 1).sort((a, b) => b.length - a.length);
  return [...new Set([phrase, ...single])].filter(Boolean);
}
