// Tooltips for the whole window, the slide editor's included, in the app's own
// style: one line, the key as a keycap. Most controls say nothing (tip.ts).
//
// One layer serves every control, so the words stay in each control's `title`
// (where screen readers find them too) and the browser's grey box never
// shows. The editor's own text is left alone, but not the blocks in it that
// are drawn by themselves, such as an embedded page or a picture.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

import { overlaps } from "../features/browser/bounds";
import { useOcclusion } from "../features/browser/occlusion";
import { usePresence } from "../lib/presence";
import { type Said, tipOf } from "./tip";

/** A tooltip fades out in this long (the fast step). */
const TIP_EXIT_MS = 90;

/** How long the pointer rests on a control before its tooltip shows: long enough that none comes up on the way to something else. */
export const TIP_DELAY_MS = 700;
const GAP = 6;
const EDGE = 8;

interface Tip extends Said {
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

/** Whether it is part of the text of an editor, where a change to an attribute is a change to the text. In a block that holds no text of its own the editor looks away. */
function inText(el: Element): boolean {
  const near = el.closest("[contenteditable], .ProseMirror");
  if (!near) return false;
  if (near.getAttribute("contenteditable") !== "false") return true;
  const text = near.closest(".ProseMirror");
  for (let at: Element | null = el; at && at !== text; at = at.parentElement) {
    const drawn = (at as { pmViewDesc?: { contentDOM?: Node | null } }).pmViewDesc;
    if (drawn) return Boolean(drawn.contentDOM);
  }
  return Boolean(text);
}

/** Whether a control's title is the app's to show. A frame's is its name for screen readers, and a terminal's says at the pointer where the link there leads. */
const ours = (el: Element) => !el.matches("iframe, .kasten-term-host") && !el.closest(".kasten-tip") && !inText(el);

/** The control a pointer or focus is on, if it has a tooltip to show. */
function tipped(target: EventTarget | null): HTMLElement | null {
  const el = target instanceof Element ? target.closest<HTMLElement>("[title]") : null;
  return el && ours(el) ? el : null;
}

/** Every control with a title around a place. The browser shows the nearest of them that says something: over a button in a row, the row's. */
function around(place: Element | null): HTMLElement[] {
  const all: HTMLElement[] = [];
  for (let el = place; el; el = el.parentElement) if (el.hasAttribute("title") && ours(el)) all.push(el as HTMLElement);
  return all;
}

export function Tooltips() {
  const [tip, setTip] = useState<Tip | null>(null);
  const [style, setStyle] = useState<CSSProperties | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    /** What says something, or is about to. */
    let target: HTMLElement | null = null;
    /** What the pointer is on until it has left it, whatever happens meanwhile: a press, a key, a new title. */
    let at: Element | null = null;
    /** Those without their titles just now, so that the browser shows no box of its own: all around the pointer, and what says something. */
    let held: HTMLElement[] = [];
    /** What was just pressed: its name is known, so it says nothing until the pointer has left it. */
    let pressed: Element | null = null;

    /** An empty title stands in for its own. So one that the app gives it meanwhile is seen and taken too, and one that it takes away does not come back. */
    const take = (el: HTMLElement) => {
      const title = el.getAttribute("title");
      if (title === null) delete el.dataset.tipTitle;
      else if (title !== "") {
        el.dataset.tipTitle = title;
        el.setAttribute("title", "");
      }
    };
    const hold = (next: HTMLElement[]) => {
      for (const el of held) {
        if (next.includes(el)) continue;
        if (el.dataset.tipTitle !== undefined && el.getAttribute("title") === "") el.setAttribute("title", el.dataset.tipTitle);
        delete el.dataset.tipTitle;
      }
      held = next;
      held.forEach(take);
    };
    const changed = new MutationObserver(() => hold(around(at)));
    /** The pointer is on `next` now. */
    const goTo = (next: EventTarget | null) => {
      const place = next instanceof Element ? next : null;
      if (place !== at) {
        at = place;
        changed.disconnect();
        for (let el = at; el; el = el.parentElement) changed.observe(el, { attributes: true, attributeFilter: ["title"] });
      }
      hold(around(at));
    };

    const hide = () => {
      clearTimeout(timer);
      target = null;
      hold(around(at));
      setTip(null);
      setStyle(null);
    };
    const show = (el: HTMLElement) => {
      const said = el.isConnected ? tipOf(el, el.getAttribute("title") || (el.dataset.tipTitle ?? "")) : null;
      if (!said) return;
      // Told with the keys, its title stays until now: a screen reader may say it.
      if (!held.includes(el)) hold([...held, el]);
      setTip({ ...said, at: el.getBoundingClientRect() });
    };
    const start = (el: HTMLElement) => {
      if (el === target || el === pressed) return;
      hide();
      target = el;
      timer = setTimeout(() => show(el), TIP_DELAY_MS);
    };

    const onOver = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      goTo(event.target);
      const el = tipped(event.target);
      if (el) start(el);
      else if (target) hide();
    };
    const onOut = (event: PointerEvent) => {
      const to = event.relatedTarget;
      const left = (el: Element | null) => el !== null && !(to instanceof Node && el.contains(to));
      if (left(pressed)) pressed = null;
      goTo(to);
      if (left(target)) hide();
    };
    const onFocus = (event: FocusEvent) => {
      const el = tipped(event.target);
      if (el && event.target instanceof Element && event.target.matches(":focus-visible")) start(el);
    };
    const onLeave = () => target && hide();
    const onDown = (event: PointerEvent) => {
      const touched = event.pointerType === "touch";
      pressed = touched ? null : tipped(event.target);
      // It may have come under a pointer that stood still.
      if (!touched) goTo(event.target);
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
      goTo(null);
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
