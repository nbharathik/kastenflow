// One small button for the whole window: it shows on what can be opened, a
// row, a card or a link, while the pointer rests on it or the keyboard focus
// is there. A click opens it beside; a right-click or the arrow down on it
// lists the other ways.
//
// It listens once, on the document, and draws one thing, so a list of
// thousands costs nothing. It stands where nothing else does (spot.ts), and
// goes at once when the view scrolls, a key is typed or a drag starts.

import "./open-button.css";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";

import { usePeek } from "../../features/peek/store";
import { titleOf } from "../../features/workspace/names";
import { useWorkspace } from "../../features/workspace/store";
import { noteAt } from "../../features/workspace/tree";
import { REST_MS } from "../../lib/motion";
import { Icon } from "../../ui/Icon";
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
/** Lower than this is a row, which keeps its look with the pointer on the button. */
const ROW = 80;

/** Makes the button's place: the name ends earlier, or the link's icon goes. */
function makePlace({ room, icon }: Spot): void {
  if (icon) icon.dataset.openHere = "";
  if (!room) return;
  room.el.dataset.openRoom = "";
  room.el.style.setProperty("--open-room", `${room.width}px`);
}
function leavePlace({ el, room, icon }: Shown): void {
  delete el.dataset.openOver;
  delete icon?.dataset.openHere;
  if (!room) return;
  delete room.el.dataset.openRoom;
  room.el.style.removeProperty("--open-room");
}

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
    /** Where the focus was before the menu took it. */
    let before: Element | null = null;
    let frame = 0;

    const inHost = (target: EventTarget | null) => target instanceof Node && host.current?.contains(target) === true;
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
      leavePlace(now);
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
      if (now) leavePlace(now);
      const spot = thing.el.isConnected ? spotFor(thing.el) : null;
      if (!spot) return hide();
      makePlace(spot);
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
      const within = inHost(event.target);
      if (now) now.el.toggleAttribute("data-open-over", within && now.box.height <= ROW);
      if (within) {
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
      if (inHost(event.target) || (listing && inMenu(event.target))) return;
      sleep();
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
        sleep();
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
      // The focus stays where it is while the pointer presses.
      onMouseDown={(event) => event.preventDefault()}
      onContextMenu={(event) => {
        event.preventDefault();
        act.current?.menu();
      }}
    >
      <button
        ref={main}
        type="button"
        aria-label={alone ? `Open ${name} to the right` : `Open ${name} beside`}
        aria-description="Down arrow for other ways to open it"
        aria-expanded={menu || undefined}
        onClick={() => act.current?.open(() => openAs(path, alone ? "right" : "peek-side"))}
      >
        <Icon name={alone ? "split" : "peek-side"} className={glyph} />
      </button>
      {menu && <FloatingMenu label={`Open ${name}`} items={items} at="right" anchor={host} firstFocused={shown.focus !== null} onClose={() => act.current?.shut()} />}
    </div>,
    document.body,
  );
}
