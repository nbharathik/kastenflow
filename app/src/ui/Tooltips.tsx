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

/** The control a pointer or focus is on, if it has a tooltip to show. */
function tipped(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest<HTMLElement>("[title], [data-tip-title]");
  // A frame's title is its name for screen readers.
  return !el || el.matches("iframe") || el.closest(".kasten-tip") || inText(el) ? null : el;
}

export function Tooltips() {
  const [tip, setTip] = useState<Tip | null>(null);
  const [style, setStyle] = useState<CSSProperties | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let target: HTMLElement | null = null;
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
      target = null;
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
      setTip({ ...said, at: el.getBoundingClientRect() });
    };
    const start = (el: HTMLElement, pointer: boolean) => {
      if (el === target || el === pressed) return;
      hide();
      target = el;
      // With the keys it stays a moment longer: a screen reader may say it.
      if (pointer) hold(el);
      timer = setTimeout(() => show(el), TIP_DELAY_MS);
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
