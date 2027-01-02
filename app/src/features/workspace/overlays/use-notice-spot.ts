// Where the notices go so that they never lie over the box a chat is written
// in: beside the chat at the right, or above its box where there is no room
// beside it. One that went wrong stays until it is closed, so it would keep
// covering the text and the Send button. The round AI button is never covered
// either, nor the bar over a list's picked rows, nor the open backup popover:
// the notices stand above them.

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
/** What moves the button up over a bar (features/chat/AiButton.tsx). */
const AI_CORNER = ".kasten-ai-corner";
/** Not the copy of a bar that is fading out, and not the small one in the sidebar. */
const PICK_BAR = ".ui-pickbar:not([data-ghost], .is-inline)";
const BACKUP = ".kasten-backup-popover";
const COLUMN = "aside.kasten-chat-dock, aside.kasten-ai-panels";

/** The top of the AI button where it comes to rest, though it may be gliding there now. */
function restingTop(button: Element): number {
  const { top } = button.getBoundingClientRect();
  const corner = button.closest<HTMLElement>(AI_CORNER);
  if (!corner || typeof DOMMatrix === "undefined") return top;
  const at = (transform: string) => new DOMMatrix(transform === "none" ? "" : transform).m42;
  return top - at(getComputedStyle(corner).transform) + at(corner.style.transform);
}

/** What a notice stack `height` tall must be moved by; null where it is in nobody's way. `left` for the corner beside the sidebar. */
export function noticeSpot(height: number, left: boolean): { right?: number; bottom?: number } | null {
  const [wide, high] = [window.innerWidth, window.innerHeight];
  const from = left ? EDGE : wide - EDGE - WIDEST;
  const backup = document.querySelector(BACKUP)?.getBoundingClientRect();
  if (backup?.width && backup.right > from && backup.left < from + WIDEST) return { bottom: high - backup.top + 8 };
  const all = [...document.querySelectorAll<HTMLElement>(COMPOSER)].map((el) => ({ el, at: el.getBoundingClientRect() })).filter(({ at }) => at.width > 0 && at.bottom > high - ABOVE_BAR - Math.max(height, 40));
  /** The chats' boxes that a stack with its left side at `start` would lie on. */
  const under = (start: number) => all.filter(({ at }) => at.right > start && at.left < start + WIDEST);
  const boxes = under(from);
  if (boxes.length === 0) {
    const button = left ? null : document.querySelector(AI_BUTTON);
    const bars = [...document.querySelectorAll(PICK_BAR)].map((el) => el.getBoundingClientRect()).filter((at) => at.width > 0 && at.right > from && at.left < from + WIDEST && at.bottom > high - ABOVE_BAR - 40);
    const tops = [...(button?.getBoundingClientRect().width ? [restingTop(button)] : []), ...bars.map((at) => at.top)];
    return tops.length > 0 ? { bottom: Math.round(high - Math.min(...tops)) + 8 } : null;
  }
  // Both chats can stand there, one beside the other: the notices go on until nothing is under them.
  for (let met = left ? [] : boxes; met.length > 0; ) {
    const beside = Math.min(...met.map(({ el }) => el.closest(COLUMN)?.getBoundingClientRect().left ?? 0));
    if (beside < NARROWEST + EDGE * 2) break;
    met = under(beside - EDGE - WIDEST);
    if (met.length === 0) return { right: wide - beside + EDGE };
  }
  return { bottom: high - Math.min(...boxes.map(({ at }) => at.top)) + 8 };
}

/** The style that keeps the notices in `stack` off a chat's box, kept up to date while there are any. */
export function useNoticeSpot(stack: RefObject<HTMLElement | null>, showing: boolean, left: boolean): CSSProperties | undefined {
  const [spot, setSpot] = useState<{ right?: number; bottom?: number } | null>(null);
  const toasts = useWorkspace((s) => s.toasts);
  const layout = useWorkspace((s) => s.layout);
  const place = useWorkspace((s) => s.place);
  const chat = useShell((s) => s.chatOpen);
  const mini = useShell((s) => s.miniOpen);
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
    // The AI button goes up and down by a style, which is no change of size.
    const moves = typeof MutationObserver === "undefined" ? null : new MutationObserver(measure);
    const corner = document.querySelector(AI_CORNER);
    if (corner) moves?.observe(corner, { attributes: true, attributeFilter: ["style"] });
    // A reminder grows once its code is there.
    if (stack.current) sizes?.observe(stack.current);
    window.addEventListener("resize", measure);
    // The mini chat comes in a little smaller than it is: it stands in its place only at the end.
    const ended = (event: Event) => {
      if (event.target instanceof Element && event.target.matches(COLUMN)) measure();
    };
    document.addEventListener("animationend", ended);
    document.addEventListener("transitionend", ended);
    window.addEventListener("kasten-corner", measure);
    // A chat that was still loading takes the keyboard once it is there. A press on a notice focuses it too: it must not move away under the pointer, or the press is lost.
    const onFocus = (event: FocusEvent) => {
      if (!stack.current?.contains(event.target as Node)) measure();
    };
    document.addEventListener("focusin", onFocus);
    return () => {
      clearTimeout(settled);
      sizes?.disconnect();
      moves?.disconnect();
      window.removeEventListener("resize", measure);
      document.removeEventListener("animationend", ended);
      document.removeEventListener("transitionend", ended);
      window.removeEventListener("kasten-corner", measure);
      document.removeEventListener("focusin", onFocus);
    };
  }, [showing, left, stack, toasts, layout, place, chat, mini, backup]);

  return showing && spot ? spot : undefined;
}
