// A modal panel over a dimmed window: dialogs, the palette, the template
// gallery, center peek. Closes on Escape or a press outside the panel,
// keeps Tab inside it, and gives focus back afterwards.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { useOccludes } from "../features/browser/occlusion";
import { useLeaveGhost } from "../lib/presence";
import { keepTabInside } from "./focus-trap";
import { openLayer } from "./layers";
import { focusIsLost, focusMovedOn, openedFrom, placeOf, returnFrom, returnTo } from "./place";

/** How long the modal takes to fade out (the base step, as ui.css). */
const EXIT_MS = 140;

/** A press this soon after the modal opened is the second half of the
 * double-click that opened it, not a press outside. */
const DOUBLE_CLICK_MS = 450;

interface ModalProps {
  /** The dialog's name, or `labelledBy`: the id of the heading that names it. */
  label?: string;
  labelledBy?: string;
  describedBy?: string;
  /** "alertdialog" for a question before a step that is hard to take back. */
  role?: "dialog" | "alertdialog";
  onClose: () => void;
  className?: string;
  /** The panel brings its own look (the palette, the gallery); the modal
   * only dims the window and places the panel, higher up, where a search
   * box belongs. */
  plain?: boolean;
  children: ReactNode;
}

export function Modal({ label, labelledBy, describedBy, role = "dialog", onClose, className = "", plain, children }: ModalProps) {
  const panel = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const opened = useRef(0);
  // Taken as the modal first renders, before a field inside takes focus.
  const [place] = useState(() => placeOf(document.activeElement));
  // A browser tab's page is drawn above the window: it steps aside while this is open.
  useOccludes();
  // The window and panel fade out as the parent takes the modal away.
  useLeaveGhost(overlay, EXIT_MS, false);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    opened.current = performance.now();
    // A field that asked for focus keeps it; otherwise the panel takes it.
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus({ preventScroll: true });
    const mine = panel.current;
    if (mine) openedFrom(mine, place);
    const layer = openLayer();
    const onKey = (event: KeyboardEvent) => {
      // A dialog or a menu opened over this one takes Escape and keeps Tab to itself.
      if (!layer.isTop()) return;
      // Menus inside the panel close first; they stop the event.
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        close.current();
      }
      keepTabInside(event, panel.current);
    };
    // What had the focus went away while the dialog is open: the dialog has the key, not the page behind it, whose keys work
    // when nothing has the focus.
    const holdFocus = () => {
      if (layer.isTop() && focusIsLost()) panel.current?.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", holdFocus, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", holdFocus, true);
      document.removeEventListener("keydown", onKey);
      layer.close();
      // Mounted twice in a development build: the dialog is still here, and so is the focus in its field.
      if (mine?.isConnected) return;
      // Focus goes back to where it was, or next to it, only when it fell to nothing as the panel was taken away: a
      // command that moved focus on purpose, as the palette's does, keeps what it chose.
      if (focusMovedOn(mine)) return;
      // Over another dialog it stays in that one, also when what it was in is gone from there.
      const under = [...document.querySelectorAll<HTMLElement>('[aria-modal="true"]')].at(-1);
      if (!under) returnFrom(place);
      else if (!returnTo(place.filter((el) => under.contains(el)))) under.focus({ preventScroll: true });
    };
  }, [place]);

  return createPortal(
    <div
      ref={overlay}
      className={`ui-overlay${plain ? " is-high" : ""}`}
      onMouseDown={(event) => {
        // The mouse's side buttons (3 and 4) go back and forward; they are not a press outside.
        if (event.button > 2 || event.target !== event.currentTarget || performance.now() - opened.current <= DOUBLE_CLICK_MS) return;
        // The press takes the focus nowhere: what closing brings (a question, the place before) has it.
        event.preventDefault();
        close.current();
      }}
    >
      <div aria-hidden="true" className="ui-overlay-grip" data-tauri-drag-region="" />
      <div
        ref={panel}
        role={role}
        aria-modal="true"
        aria-label={labelledBy ? undefined : label}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        tabIndex={-1}
        className={plain ? `outline-none ${className}` : `ui-modal ${className}`}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
