import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";

import { originFor, useLeaveGhost } from "../../../lib/presence";
import { keepTabInside } from "../../../ui/focus-trap";
import { byKeyboard } from "../../../ui/last-input";
import { openLayer, type Layer } from "../../../ui/layers";
import { focusMovedOn, openedFrom, placeOf, returnFrom, type Place } from "../../../ui/place";
import { useOccludesElement } from "../../browser/occlusion";

/** A popup fades out in this long (the fast step). */
const EXIT_MS = 140;

/** Room kept to the window's edge. */
const EDGE = 8;

/** Keeps a popup that is placed by its own styles inside a low window: it gets shorter and scrolls. */
function fitHeight(box: HTMLElement): void {
  const { top, bottom } = box.getBoundingClientRect();
  // What it still grows by as it comes into view.
  const more = box.offsetHeight - (bottom - top);
  const over = Math.max(0, bottom + more - (window.innerHeight - EDGE), EDGE - (top - more));
  if (over === 0) return;
  box.style.maxHeight = `${Math.max(120, box.offsetHeight - Math.ceil(over))}px`;
  box.style.overflowY = "auto";
}

interface PopupProps {
  label: string;
  /** "menu" for a list of actions; a dialog otherwise. */
  role?: "dialog" | "menu";
  className?: string;
  style?: CSSProperties;
  /** Whether its first control has the focus as it opens (the default), or the popup itself. */
  firstFocused?: boolean;
  /** False leaves the focus where it is: the popup came with a click in a text, which may be typed in next. */
  takesFocus?: boolean;
  /** The button that toggles the popup; clicks on it are left to it. */
  anchor?: RefObject<HTMLElement | null>;
  onClose: () => void;
  children: ReactNode;
}

/** A small floating panel that closes on Escape or a click outside it.
 * The focus moves into it as it opens, stays inside a dialog while Tab is
 * pressed, and goes back to the button that opened it as it closes, or to
 * what is next to it when that is gone. Escape is for the top one alone. */
export function Popup({ label, role = "dialog", className = "", style, firstFocused = true, takesFocus = true, anchor, onClose, children }: PopupProps) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const layer = useRef<Layer | null>(null);
  const place = useRef<Place | null>(null);
  // Read before a field in the popup takes the focus for itself.
  const [opener] = useState(() => placeOf(document.activeElement));
  // A browser tab's page beside the popup steps aside while it is open.
  useOccludesElement(ref);
  // It fades out as its parent takes it away.
  useLeaveGhost(ref, EXIT_MS, true);
  // It grows out of its button, on the side the button is on. Placed again a
  // frame later, for menus that are put in place after their first layout.
  const fitted = style !== undefined;
  useLayoutEffect(() => {
    const grow = () => {
      const box = ref.current;
      const at = anchor?.current;
      if (box && at) box.style.transformOrigin = originFor(at.getBoundingClientRect(), box.getBoundingClientRect());
      // A menu's place and height are worked out by the menu (shell/FloatingMenu.tsx).
      if (box && !fitted) fitHeight(box);
    };
    grow();
    const frame = requestAnimationFrame(grow);
    return () => cancelAnimationFrame(frame);
  }, [anchor, fitted]);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const mine = openLayer();
    layer.current = mine;
    return mine.close;
  }, []);

  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node;
      // A menu or a dialog opened from this one is outside it on the page, but part of it to the person.
      if (!layer.current?.isTop()) return;
      if (!ref.current?.contains(target) && !anchor?.current?.contains(target)) close.current();
    };
    const onKey = (event: KeyboardEvent) => {
      // Escape in a submenu closes that submenu (its own handler), not the menu around it.
      if (event.key === "Escape") {
        if (!layer.current?.isTop() || (document.activeElement as HTMLElement | null)?.closest?.("[data-menu-sub]")) return;
        // Used up here: the dialog or side peek behind keeps its own Escape for the next press.
        event.preventDefault();
        close.current();
      } else if (role === "dialog" && ref.current?.contains(document.activeElement)) keepTabInside(event, ref.current);
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [anchor, role]);

  // In as it opens (a field that focuses itself keeps it), back as it closes.
  useEffect(() => {
    const root = ref.current;
    // Looked for once: mounted a second time (a development build does), the focus is in the popup itself.
    if (!place.current) {
      const button = placeOf(anchor?.current);
      const was = opener;
      // Opened by a key from somewhere else (a command, a shortcut), back is there and not on the button.
      place.current = byKeyboard() ? [...was, ...button] : [...button, ...was];
    }
    const back = place.current;
    if (root) openedFrom(root, back);
    if (takesFocus && root && !root.contains(document.activeElement)) {
      // A hidden field (the one that takes a file) cannot have it: the focus would stay outside.
      const first = firstFocused ? root.querySelector<HTMLElement>("input:not([disabled], [hidden]), button:not([disabled], [aria-disabled='true']), [tabindex='0']") : null;
      (first ?? root).focus({ preventScroll: true });
    }
    return () => {
      if (!root?.isConnected && !focusMovedOn(root)) returnFrom(back);
    };
    // Only as it opens and closes.
  }, []);

  return (
    <div ref={ref} role={role} aria-label={label} tabIndex={-1} className={`kasten-popup ${className}`} style={style}>
      {children}
    </div>
  );
}
