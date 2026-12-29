// Tooltips for the whole window, in the app's own style. They say little, so
// that nothing pops up as the pointer passes by: the name and the shortcut of
// a control that shows only an icon, "Zoom in (+)" with the key as a keycap,
// or a name in full where there was no room for it. Never contents, never
// more than one line, and nothing that can be read already. The one exception
// is what is wrong with a thing, which is said nowhere else (`data-tip`).
//
// One layer serves every control, so the words stay in each control's `title`
// (where screen readers find them too) and the browser's grey box never
// shows. Nothing inside the editor's text is touched: the editor owns that
// part of the page.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

import { overlaps } from "../features/browser/bounds";
import { useOcclusion } from "../features/browser/occlusion";
import { usePresence } from "../lib/presence";

/** A tooltip fades out in this long (the fast step). */
const TIP_EXIT_MS = 90;

/** How long the pointer rests on a control before its tooltip shows. */
export const TIP_DELAY_MS = 400;
/** Moving on to the next control this soon shows its tooltip at once. */
const WARM_MS = 300;
const GAP = 6;
const EDGE = 8;

/** Brackets at the end of a title that hold keys rather than words. */
const KEYS = /^(?:\S{1,3}|.*(?:Ctrl|Shift|Alt|Cmd|Option|⌘|⌥|⇧|Esc|Enter|Tab|Space|scroll|\+).*|[A-Z] then [A-Z])$/;

/** A title's words, and the shortcut in brackets it ends with, if any. */
export function splitTip(title: string): { text: string; keys?: string } {
  const found = /^(.*\S)\s+\(([^()]{1,32})\)$/.exec(title.trim());
  if (!found || !KEYS.test(found[2]!)) return { text: title.trim() };
  return { text: found[1]!, keys: found[2]! };
}

interface Tip {
  text: string;
  keys?: string;
  at: DOMRect;
}

/** Below the control, centred, or above it near the window's bottom and where a web page, which is drawn over everything here, would cover it. */
function placeTip(at: DOMRect, size: DOMRect): CSSProperties {
  const left = Math.max(EDGE, Math.min(at.left + at.width / 2 - size.width / 2, window.innerWidth - EDGE - size.width));
  const below = at.bottom + GAP;
  const under = Object.values(useOcclusion.getState().areas).some((page) => overlaps(page, { left, top: below, right: left + size.width, bottom: below + size.height }));
  const top = under || below + size.height > window.innerHeight - EDGE ? at.top - GAP - size.height : below;
  return { left, top };
}

/** The control a pointer or focus is on, if it has a tooltip to show. */
function tipped(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest<HTMLElement>("[title], [data-tip-title]");
  // A frame's title is its name for screen readers.
  if (!el || el.matches("iframe") || el.closest(".ProseMirror, [contenteditable='true'], .kasten-tip")) return null;
  return el;
}

/** A name has letters in it: a number, an emoji or a key does not say what a control is. */
const NAME = /\p{L}{2}/u;

const spaced = (words: string) => words.replace(/\s+/g, " ").trim();

/** Whether the words in it can be seen. */
const inSight = (el: Element) => !el.matches(".sr-only, select, svg") && (el.checkVisibility?.({ visibilityProperty: true }) ?? true);

/** The words a control shows, without those only a screen reader gets. */
function shownWords(el: Element): string {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el.value || el.placeholder;
  if (el instanceof HTMLSelectElement) return el.selectedOptions[0]?.textContent ?? "";
  return [...el.childNodes].map((node) => (node instanceof Text ? node.data : node instanceof Element && inSight(node) ? ` ${shownWords(node)} ` : "")).join("");
}

/** The part of a control that has no room for its name. */
function cutPart(el: HTMLElement): HTMLElement | undefined {
  return [el, ...el.querySelectorAll<HTMLElement>("*")].find((part) => part.scrollWidth > part.clientWidth + 1 && getComputedStyle(part).overflowX !== "visible" && NAME.test(shownWords(part)));
}

/** What stands in a part in full; several things beside each other (chips) as a list. */
function inFull(part: HTMLElement): string {
  const things = [...part.children].map((child) => spaced(shownWords(child))).filter(Boolean);
  const alone = [...part.childNodes].every((node) => !(node instanceof Text) || node.data.trim() === "");
  return alone && things.length > 1 ? things.join(", ") : spaced(shownWords(part));
}

/** What the tip of a control says, or null where it would say nothing new. */
export function tipOf(el: HTMLElement, title: string): Omit<Tip, "at"> | null {
  const said = splitTip(title.split("\n", 1)[0]!);
  if (!said.text) return null;
  const words = spaced(shownWords(el));
  if (!NAME.test(words) || el.dataset.tip !== undefined || el.matches(":disabled, [aria-disabled='true']")) return said;
  const part = cutPart(el);
  if (part) return { ...said, text: inFull(part) };
  // Cut by hand: "A long na…".
  if (words.endsWith("…") && said.text.startsWith(words.slice(0, -1)) && said.text !== words) return said;
  return said.keys ? said : null;
}

export function Tooltips() {
  const [tip, setTip] = useState<Tip | null>(null);
  const [style, setStyle] = useState<CSSProperties | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let target: HTMLElement | null = null;
    let shown = false;
    let lastShown = -Infinity;
    /** What was just pressed: its name is known, so it says nothing until the pointer has left it. */
    let pressed: Element | null = null;

    const hide = () => {
      clearTimeout(timer);
      if (target) {
        const title = target.dataset.tipTitle;
        // The control keeps a title the app gave it meanwhile.
        if (title !== undefined && !target.hasAttribute("title")) target.setAttribute("title", title);
        delete target.dataset.tipTitle;
      }
      if (shown) lastShown = performance.now();
      target = null;
      shown = false;
      setTip(null);
      setStyle(null);
    };
    /** Takes the title off for as long as the pointer is there, so that the browser's own box stays away. */
    const hold = (el: HTMLElement): string => {
      const title = el.getAttribute("title") ?? el.dataset.tipTitle ?? "";
      el.dataset.tipTitle = title;
      el.removeAttribute("title");
      return title;
    };
    const show = (el: HTMLElement) => {
      const said = el.isConnected ? tipOf(el, hold(el)) : null;
      if (!said) return;
      shown = true;
      setTip({ ...said, at: el.getBoundingClientRect() });
    };
    const start = (el: HTMLElement, pointer: boolean) => {
      if (el === target || el === pressed) return;
      hide();
      target = el;
      // With the keys it stays a moment longer: a screen reader may say it.
      if (pointer) hold(el);
      timer = setTimeout(() => show(el), performance.now() - lastShown < WARM_MS ? 0 : TIP_DELAY_MS);
    };

    const onOver = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const el = tipped(event.target);
      if (el) start(el, true);
      else if (target) hide();
    };
    const onOut = (event: PointerEvent) => {
      if (pressed && !(event.relatedTarget instanceof Node && pressed.contains(event.relatedTarget))) pressed = null;
      if (target && !(event.relatedTarget instanceof Node && target.contains(event.relatedTarget))) hide();
    };
    const onFocus = (event: FocusEvent) => {
      const el = tipped(event.target);
      if (el && event.target instanceof Element && event.target.matches(":focus-visible")) start(el, false);
    };
    const onLeave = () => target && hide();
    const onDown = (event: PointerEvent) => {
      pressed = event.pointerType === "touch" ? null : tipped(event.target);
      onLeave();
    };

    document.addEventListener("pointerover", onOver);
    document.addEventListener("pointerout", onOut);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onLeave);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onLeave, true);
    document.addEventListener("scroll", onLeave, true);
    window.addEventListener("blur", onLeave);
    return () => {
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onLeave);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onLeave, true);
      document.removeEventListener("scroll", onLeave, true);
      window.removeEventListener("blur", onLeave);
      hide();
    };
  }, []);

  // Measured once drawn, then placed before the first paint.
  useLayoutEffect(() => {
    if (tip && box.current) setStyle(placeTip(tip.at, box.current.getBoundingClientRect()));
  }, [tip]);

  // The last tooltip stays, fading, for a moment after it is hidden.
  const { present, state } = usePresence(Boolean(tip), TIP_EXIT_MS);
  const last = useRef<{ tip: Tip; style: CSSProperties } | null>(null);
  if (tip && style) last.current = { tip, style };
  const view = tip ? { tip, style } : last.current;
  if (!present || !view) return null;
  return createPortal(
    <div ref={box} role="tooltip" data-state={state} className="kasten-tip" style={view.style ?? { left: 0, top: 0, visibility: "hidden" }}>
      <span>{view.tip.text}</span>
      {view.tip.keys && <kbd>{view.tip.keys}</kbd>}
    </div>,
    document.body,
  );
}
