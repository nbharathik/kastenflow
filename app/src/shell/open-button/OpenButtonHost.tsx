// One small button for the whole window: it shows on what can be opened, a
// row, a card or a link, while the pointer rests on it or the keyboard focus
// is there. A click opens it beside; a right-click or the arrow down on it
// lists the other ways.
//
// It listens once, on the document, and draws one thing, so a list of
// thousands costs nothing. It takes the place of the icon at the left of the
// name (spot.ts), and goes at once when the view scrolls, a key is typed or a
// drag starts. The pointer goes through it to its thing, which so keeps the
// look it has under the pointer: a press on the button is taken here, before
// the thing hears of it.

import "./open-button.css";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";

import { usePeek } from "../../features/peek/store";
import { titleOf } from "../../features/workspace/names";
import { useWorkspace } from "../../features/workspace/store";
import { noteAt } from "../../features/workspace/tree";
import { REST_MS } from "../../lib/motion";
import { Icon } from "../../ui/Icon";
import { ROW_OPENED } from "../../ui/useListKeys";
import { FloatingMenu } from "../FloatingMenu";
import { waysToOpen } from "../open-menu/items";
import { isDeckTarget, openAs } from "../open-menu/target";
import { findThing, focusedThing, pathOfThing, type Thing } from "./find";
import { SIZE, spotFor, type Spot } from "./spot";

/** It stays this long after the pointer left its thing, to be reached over a small gap. */
export const LEAVE_MS = 120;

interface Shown extends Thing, Spot {
  /** Shown for the keyboard focus, which is here. */
  focus: HTMLElement | null;
  box: DOMRect;
}

const MODIFIERS = new Set(["Control", "Shift", "Alt", "Meta"]);
/** The menu's own box, which is drawn elsewhere on the page. */
const inMenu = (target: EventTarget | null) => target instanceof Element && target.closest(".kasten-popup") !== null;
const moved = (a: DOMRect, b: DOMRect) => a.left !== b.left || a.top !== b.top || a.right !== b.right || a.bottom !== b.bottom;

/** Opens the thing as a press on the button does: beside, and what has no peek to the right. */
const openIt = (path: string) => openAs(path, isDeckTarget(path) ? "right" : "peek-side");

interface Actions {
  menu(): void;
  shut(): void;
  open(act: () => void): void;
}

export default function OpenButtonHost() {
  const [shown, setShown] = useState<Shown | null>(null);
  const [menu, setMenu] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  const act = useRef<Actions | null>(null);

  useEffect(() => {
    let now: Shown | null = null;
    let listing = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let waiting: HTMLElement | null = null;
    /** Runs once the pointer has left what the button stands on, also while it is on its way over other things. */
    let leaving: ReturnType<typeof setTimeout> | undefined;
    /** Nothing shows for the pointer until it really moves again: a view that scrolls or changes under it sends events too. */
    let asleep = false;
    /** The focus goes back to its thing on the way to somewhere else. */
    let passing = false;
    /** Put away with Escape, until the focus moves on. */
    let dismissed: Element | null = null;
    /** The press that goes on is the button's: what it will do. */
    let pressed: "open" | "shut" | null = null;
    /** Where the focus was before the menu took it. */
    let before: Element | null = null;
    let frame = 0;

    const inHost = (target: EventTarget | null) => target instanceof Node && host.current?.contains(target) === true;
    /** The pointer is on the button. */
    const onIt = ({ clientX: x, clientY: y }: MouseEvent) => now !== null && x >= now.left && x < now.left + now.size && y >= now.top && y < now.top + now.size;
    const lightUp = (on: boolean) => host.current?.toggleAttribute("data-over", on);
    const forget = () => {
      clearTimeout(timer);
      waiting = null;
    };
    const quietly = (el: Element | null | undefined) => {
      passing = true;
      if (el instanceof HTMLElement) el.focus({ preventScroll: true });
      passing = false;
    };
    const list = (on: boolean) => {
      listing = on;
      setMenu(on);
    };
    const stay = () => {
      clearTimeout(leaving);
      leaving = undefined;
    };
    const leave = () => {
      if (now && !now.focus) leaving ??= setTimeout(drop, LEAVE_MS);
    };
    const hide = () => {
      forget();
      drop();
    };
    const drop = () => {
      stay();
      if (!now) return;
      // The focus does not go with the button.
      if (inHost(document.activeElement)) quietly(now.focus ?? before);
      delete now.icon.dataset.openHere;
      now = null;
      watch.disconnect();
      cancelAnimationFrame(frame);
      frame = 0;
      list(false);
      setShown(null);
    };
    const show = (thing: Thing, focus: HTMLElement | null) => {
      forget();
      stay();
      if (now) delete now.icon.dataset.openHere;
      const spot = thing.el.isConnected ? spotFor(thing.el) : null;
      if (!spot) return hide();
      spot.icon.dataset.openHere = "";
      now = { ...thing, ...spot, focus, box: thing.el.getBoundingClientRect() };
      setShown(now);
      watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-opens", "data-link-path", "data-row"] });
    };
    /** The view changed: the thing may be gone, be another one now or stand elsewhere. */
    const look = () => {
      frame = 0;
      if (!now) return;
      const { el, path, focus, box } = now;
      if (!el.isConnected || pathOfThing(el) !== path) hide();
      else if (moved(box, el.getBoundingClientRect())) {
        if (focus && !listing) show({ el, path }, focus);
        else hide();
      }
    };
    const watch = new MutationObserver(() => {
      frame ||= requestAnimationFrame(look);
    });
    const sleep = () => {
      asleep = true;
      hide();
    };

    const onOver = (event: PointerEvent) => {
      if (listing) return;
      if (event.pointerType === "touch") return hide();
      if (onIt(event)) {
        stay();
        return forget();
      }
      if (asleep || event.buttons !== 0) return;
      const thing = findThing(event.target);
      if (thing && thing.el === waiting) return;
      forget();
      if (thing && thing.el === now?.el) return stay();
      leave();
      if (!thing) return;
      waiting = thing.el;
      timer = setTimeout(() => show(thing, null), REST_MS);
    };
    const onMove = (event: PointerEvent) => {
      if (now) lightUp(onIt(event));
      if (!asleep || event.buttons !== 0 || (event.movementX === 0 && event.movementY === 0)) return;
      asleep = false;
      onOver(event);
    };
    /** Out of the window. */
    const onOut = (event: PointerEvent) => {
      if (event.relatedTarget !== null || listing) return;
      forget();
      leave();
    };
    const onDown = (event: PointerEvent) => {
      pressed = null;
      if (inHost(event.target) || (listing && inMenu(event.target))) return;
      if (event.button === 1 || !onIt(event)) return sleep();
      take(event);
      if (event.button === 0) pressed = listing ? "shut" : "open";
      if (listing) list(false);
    };
    /** Nobody else hears of it, and neither the focus nor a drag starts with it. */
    const take = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const onPress = (event: MouseEvent) => {
      if (event.button !== 1 && (pressed || onIt(event)) && !inHost(event.target)) take(event);
    };
    const onClick = (event: MouseEvent) => {
      const does = pressed;
      pressed = null;
      if (!does || inHost(event.target)) return;
      take(event);
      const path = now?.path;
      if (path !== undefined && does === "open" && onIt(event)) act.current?.open(() => openIt(path));
    };
    const onMenu = (event: MouseEvent) => {
      if (inHost(event.target) || !onIt(event)) return;
      take(event);
      act.current?.menu();
    };
    const onScroll = (event: Event) => {
      if (listing && inMenu(event.target)) return;
      if (now || waiting) sleep();
    };
    const onFocus = (event: FocusEvent) => {
      if (passing || listing || inHost(event.target)) return;
      // Back from the menu: the button is still there.
      if (now && event.target === now.focus) return;
      if (event.target !== dismissed) dismissed = null;
      const thing = dismissed ? null : focusedThing(event.target);
      if (thing) show(thing, event.target as HTMLElement);
      else if (now?.focus) hide();
    };

    /** Tab: from the thing to the button, back again, and on to what comes after the thing. */
    const onTab = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      const at = document.activeElement;
      if (inHost(at)) {
        if (event.shiftKey && now?.focus) {
          event.preventDefault();
          event.stopPropagation();
          quietly(now.focus);
          return;
        }
        // The browser goes on from the thing, as if the button stood right after it.
        hide();
        return;
      }
      const thing = event.shiftKey || at === dismissed ? null : focusedThing(at, true);
      if (!thing) return;
      // It may have gone with a scroll: it is back before the focus moves to it.
      flushSync(() => show(thing, at as HTMLElement));
      if (!main.current) return;
      event.preventDefault();
      event.stopPropagation();
      main.current.focus({ preventScroll: true });
    };
    const onKey = (event: KeyboardEvent) => {
      if (listing || MODIFIERS.has(event.key)) return;
      if (event.key === "Tab") return onTab(event);
      const within = inHost(event.target);
      if (event.key === "Escape") {
        if (!now) return;
        dismissed = now.focus;
        // From the button itself the press is used up; from the thing, the view may have a use for it.
        if (within) {
          event.preventDefault();
          event.stopPropagation();
        }
        return sleep();
      }
      if (within && event.key === "ArrowDown") {
        event.preventDefault();
        event.stopPropagation();
        act.current?.menu();
      } else if (!within && !now?.focus) sleep();
    };

    act.current = {
      menu: () => {
        if (!now || listing) return;
        // The menu gives the focus back to where it was as it opened: to the thing, which outlives the button.
        if (inHost(document.activeElement)) quietly(now.focus ?? before);
        before = document.activeElement;
        list(true);
      },
      shut: () => list(false),
      open: (go) => {
        const el = now?.el;
        sleep();
        el?.dispatchEvent(new CustomEvent(ROW_OPENED, { bubbles: true }));
        go();
      },
    };

    const stopPeek = usePeek.subscribe(({ peek }) => {
      if (now && peek?.path === now.path) hide();
    });
    document.addEventListener("pointerover", onOver);
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerout", onOut);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("mousedown", onPress, true);
    document.addEventListener("pointerup", onPress, true);
    document.addEventListener("mouseup", onPress, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("contextmenu", onMenu, true);
    document.addEventListener("dragstart", sleep, true);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", sleep);
    window.addEventListener("blur", hide);
    return () => {
      hide();
      stopPeek();
      act.current = null;
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("mousedown", onPress, true);
      document.removeEventListener("pointerup", onPress, true);
      document.removeEventListener("mouseup", onPress, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("contextmenu", onMenu, true);
      document.removeEventListener("dragstart", sleep, true);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", sleep);
      window.removeEventListener("blur", hide);
    };
  }, []);

  const path = shown?.path ?? null;
  const items = useMemo(() => {
    if (path === null) return [];
    return waysToOpen(path).map((item) => ({ ...item, onSelect: () => act.current?.open(item.onSelect) }));
  }, [path]);
  if (!shown || path === null) return null;
  const note = noteAt(useWorkspace.getState().notes, path);
  const name = note ? titleOf(note) : path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "");
  // A deck and a diagram have no peek.
  const alone = isDeckTarget(path);
  const glyph = shown.size < SIZE ? "size-[15px]" : "size-4";
  return createPortal(
    <div
      ref={host}
      className="kasten-open-button"
      style={{ left: shown.left, top: shown.top, width: shown.size, height: shown.size }}
    >
      <button
        ref={main}
        type="button"
        aria-label={alone ? `Open ${name} to the right` : `Open ${name} beside`}
        aria-description="Down arrow for other ways to open it"
        aria-expanded={menu || undefined}
        onClick={() => act.current?.open(() => openIt(path))}
        onContextMenu={(event) => {
          event.preventDefault();
          act.current?.menu();
        }}
      >
        <Icon name={alone ? "split" : "peek-side"} className={glyph} />
      </button>
      {menu && <FloatingMenu label={`Open ${name}`} items={items} at="right" anchor={host} firstFocused={shown.focus !== null} onClose={() => act.current?.shut()} />}
    </div>,
    document.body,
  );
}
