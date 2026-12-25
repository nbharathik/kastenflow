// The link the cursor is at, for Alt+Enter (open-link.ts) and for "Open the
// link here" in the palette. It imports almost nothing: the palette does not
// load the page editor.

import { firstVisible, isShown } from "../../../../shell/visible-dom";

/** Sent to the drawing of a page link to follow it; its detail is the keys of the click it stands for. */
export const OPEN_LINK = "kasten-open-link";

/** What a click says about where to open. */
export type ClickKeys = Pick<MouseEvent, "ctrlKey" | "metaKey" | "shiftKey" | "altKey"> & { button?: number };

/** A text the cursor was put in. */
export interface LinkPlace {
  dom: HTMLElement;
  /** Whether the cursor is at a link now. */
  at(): boolean;
  /** Follows that link as a click on it does; `beside` opens it to the right. */
  open(beside?: boolean): boolean;
}

/** The text that had the focus last. */
let last: LinkPlace | null = null;

export const cursorIn = (place: LinkPlace): void => void (last = place);
export const cursorGone = (place: LinkPlace): void => void (last === place && (last = null));

/** The text the cursor is in, when it is on the screen, not in another pane than the one in use, and at a link. */
export function linkHere(): LinkPlace | null {
  if (!last?.dom.isConnected || !isShown(last.dom)) return null;
  const inUse = firstVisible(".kasten-pane.is-focused");
  if (inUse && last.dom.closest(".kasten-pane") && !inUse.contains(last.dom)) return null;
  return last.at() ? last : null;
}
