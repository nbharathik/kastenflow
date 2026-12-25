import "../features/pages/editor/styles/tokens.css";
import "../features/pages/page/popups.css";
import "./menu.css";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

import { boxOf } from "../features/browser/bounds";
import { useOccludes } from "../features/browser/occlusion";
import { Popup } from "../features/pages/page/Popup";
import { moveInMenu, typeInMenu } from "../ui/menu-keys";
import type { MenuEntry } from "./menu-types";
import { atPoint, besideButton, naturalSize, windowSize, type MenuSpot } from "./menu-place";
import { MenuItems } from "./MenuRows";

interface Props {
  label: string;
  /** The entries; or, for a list with keys of its own (a list to choose from, with a field over it), `children` in their place. */
  items?: MenuEntry[];
  children?: ReactNode;
  /** Beside the button in `anchor`, on this side of it, or at a point. */
  at: "left" | "right" | { x: number; y: number };
  /** The button that opens it: its clicks are left to it, and the focus goes back there. */
  anchor?: RefObject<HTMLElement | null>;
  /** The first entry has the focus as it opens; otherwise the menu has it, so that the arrows work. */
  firstFocused: boolean;
  onClose: () => void;
  /** Extra content above the entries. */
  header?: ReactNode;
}

/** The one menu every menu is: drawn at the top of the page, so that no list
 * or pane cuts it off, inside the window and no taller than the room there is.
 * The arrows, Home, End and letters go to its entries, Tab goes on from where
 * it was opened, Escape or a press outside closes it. */
export function FloatingMenu({ label, items, at, anchor, firstFocused, onClose, header, children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<MenuSpot | null>(null);
  const menu = () => box.current?.querySelector<HTMLElement>(".kasten-popup") ?? null;
  // Over a browser tab's page it would be hidden behind it.
  useOccludes(true, () => (menu() ? boxOf(menu()!.getBoundingClientRect()) : null));

  // Placed before the first paint. Beside its button it follows the button as the window or a list scrolls; at a point it is left behind, and closes.
  const x = typeof at === "string" ? null : at.x;
  const y = typeof at === "string" ? null : at.y;
  const side = typeof at === "string" ? at : null;
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useLayoutEffect(() => {
    const place = () => {
      const el = menu();
      const button = anchor?.current?.getBoundingClientRect();
      if (!el) return;
      const next = side === null ? atPoint({ x: x!, y: y! }, naturalSize(el), windowSize()) : button && besideButton(button, naturalSize(el), windowSize(), side);
      if (next) setSpot((was) => (was && was.left === next.left && was.top === next.top && was.maxHeight === next.maxHeight ? was : next));
    };
    const moved = (event: Event) => {
      // The menu's own scrolling moves nothing.
      if (event.type === "scroll" && box.current?.contains(event.target as Node)) return;
      if (side === null) close.current();
      else place();
    };
    const left = () => side === null && close.current();
    place();
    // An entry that comes a moment later (a list still being read) makes the menu longer.
    const grown = new ResizeObserver(place);
    if (menu()) grown.observe(menu()!);
    window.addEventListener("resize", moved);
    window.addEventListener("scroll", moved, true);
    window.addEventListener("blur", left);
    return () => {
      grown.disconnect();
      window.removeEventListener("resize", moved);
      window.removeEventListener("scroll", moved, true);
      window.removeEventListener("blur", left);
    };
  }, [x, y, side, anchor]);

  const onKeyDown = (event: KeyboardEvent) => {
    // Tab closes the menu, which gives the focus back first: Tab then goes on from there.
    if (items && event.key === "Tab") onClose();
    else if (items && !moveInMenu(event, menu())) typeInMenu(event, menu());
    // The row a menu was opened from has keys of its own; the window's shortcuts still hear theirs.
    if (!event.ctrlKey && !event.metaKey && !event.altKey && !/^F\d+$/.test(event.key)) event.stopPropagation();
  };

  return createPortal(
    // Out of sight until it is placed, but not `visibility: hidden`: a hidden entry cannot take the focus.
    <div
      ref={box}
      className="fixed z-(--z-popover)"
      style={spot ? { left: spot.left, top: spot.top } : { left: 0, top: 0, opacity: 0 }}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => items && event.preventDefault()}
    >
      <Popup label={label} role={items ? "menu" : "dialog"} anchor={anchor} firstFocused={firstFocused} onClose={onClose} className={items ? "kasten-menu-box" : "kasten-menu-list"} style={{ maxHeight: spot?.maxHeight }}>
        {header}
        {items ? <MenuItems items={items} onPick={onClose} /> : children}
      </Popup>
    </div>,
    document.body,
  );
}
