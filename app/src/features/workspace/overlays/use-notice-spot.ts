// Where the notices go so that they never lie over the box a chat is written
// in: beside the chat at the right, or above its box where there is no room
// beside it. One that went wrong stays until it is closed, so it would keep
// covering the text and the Send button. The round AI button is never covered
// either, nor is the open backup popover: the notices stand above them.

import { useEffect, useState, type CSSProperties, type RefObject } from "react";

import { useShell } from "../../../lib/store";
import { useBackupPopover } from "../../backup/popover-state";
import { useWorkspace } from "../store";

/** The gap to the window's edge and the status bar (overlays.css), and the widest a notice gets. */
const EDGE = 14;
const ABOVE_BAR = 38;
const WIDEST = 400;
/** Narrower than this beside the chat, a notice goes above the box instead. */
const NARROWEST = 320;

/** A popover has come, or gone, after this long. */
const SETTLED_MS = 250;

const COMPOSER = ".kasten-chat-composer";
const AI_BUTTON = ".kasten-ai-button";
const BACKUP = ".kasten-backup-popover";
const COLUMN = "aside.kasten-chat-dock, aside.kasten-ai-panels";

/** What a notice stack `height` tall must be moved by; null where it is in nobody's way. `left` for the corner beside the sidebar. */
export function noticeSpot(height: number, left: boolean): { right?: number; bottom?: number } | null {
  const [wide, high] = [window.innerWidth, window.innerHeight];
  const from = left ? EDGE : wide - EDGE - WIDEST;
  const backup = document.querySelector(BACKUP)?.getBoundingClientRect();
  if (backup?.width && backup.right > from && backup.left < from + WIDEST) return { bottom: high - backup.top + 8 };
  const boxes = [...document.querySelectorAll<HTMLElement>(COMPOSER)]
    .map((el) => ({ el, at: el.getBoundingClientRect() }))
    .filter(({ at }) => at.width > 0 && at.right > from && at.left < from + WIDEST && at.bottom > high - ABOVE_BAR - Math.max(height, 40));
  if (boxes.length === 0) {
    const button = left ? undefined : document.querySelector(AI_BUTTON)?.getBoundingClientRect();
    return button?.width ? { bottom: high - button.top + 8 } : null;
  }
  const columns = boxes.map(({ el }) => el.closest(COLUMN)?.getBoundingClientRect().left ?? 0);
  const beside = Math.min(...columns);
  if (!left && beside >= NARROWEST + EDGE * 2) return { right: wide - beside + EDGE };
  return { bottom: high - Math.min(...boxes.map(({ at }) => at.top)) + 8 };
}

/** The style that keeps the notices in `stack` off a chat's box, kept up to date while there are any. */
export function useNoticeSpot(stack: RefObject<HTMLElement | null>, showing: boolean, left: boolean): CSSProperties | undefined {
  const [spot, setSpot] = useState<{ right?: number; bottom?: number } | null>(null);
  const toasts = useWorkspace((s) => s.toasts);
  const layout = useWorkspace((s) => s.layout);
  const place = useWorkspace((s) => s.place);
  const chat = useShell((s) => s.chatOpen);
  const backup = useBackupPopover((s) => s.open);

  useEffect(() => {
    if (!showing) return;
    const measure = () => {
      const next = noticeSpot(stack.current?.offsetHeight ?? 0, left);
      setSpot((now) => (now?.right === next?.right && now?.bottom === next?.bottom ? now : next));
    };
    measure();
    // The backup popover is still coming, or fading away.
    const settled = setTimeout(measure, SETTLED_MS);
    // A chat that opens, closes or is dragged wider makes the panes another width; its box grows with what is written.
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    for (const el of document.querySelectorAll(`.kasten-pane, ${COMPOSER}, ${AI_BUTTON}`)) sizes?.observe(el);
    // A reminder grows once its code is there.
    if (stack.current) sizes?.observe(stack.current);
    window.addEventListener("resize", measure);
    // A chat that was still loading takes the keyboard once it is there.
    document.addEventListener("focusin", measure);
    // One that opens by growing out of its button stands in its place only at the end.
    const ended = (event: Event) => {
      if (event.target instanceof Element && event.target.matches(COLUMN)) measure();
    };
    document.addEventListener("animationend", ended);
    document.addEventListener("transitionend", ended);
    return () => {
      clearTimeout(settled);
      sizes?.disconnect();
      window.removeEventListener("resize", measure);
      document.removeEventListener("focusin", measure);
      document.removeEventListener("animationend", ended);
      document.removeEventListener("transitionend", ended);
    };
  }, [showing, left, stack, toasts, layout, place, chat, backup]);

  return showing && spot ? spot : undefined;
}
