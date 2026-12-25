// The ready-made part the person is at: the one picked, or the one they went into, and which of its items. The engine says what the
// items are by where they stand, so a part counts whatever it is called and however old the deck is.

import type { Element, PartItems } from "@kasten-slides/wasm";

import { findElement } from "../session/scope.ts";
import type { EditorSession } from "../session/session.ts";

export interface PickedPart {
  element: Element;
  parts: PartItems;
  /** Which item is picked, or being typed in, from 0; null when it is the part as a whole. */
  item: number | null;
  /** Whether the person is inside the part rather than holding it. */
  entered: boolean;
}

/** The line of an agenda the caret is in, by its paragraph. The text editor writes a `ks-p` for each. */
function caretParagraph(): number | null {
  const node = document.getSelection()?.focusNode ?? null;
  const line = (node instanceof HTMLElement ? node : node?.parentElement)?.closest(".ks-text-layer .ks-p");
  return line?.parentElement ? [...line.parentElement.children].indexOf(line) : null;
}

function itemAt(parts: PartItems, picked: readonly string[]): number | null {
  if (picked.length === 0) return null;
  const holding = parts.items.flatMap((item, i) => (picked.every((id) => item.ids.includes(id)) ? [i] : []));
  if (holding.length <= 1) return holding[0] ?? null;
  // The lines of an agenda are one element: the caret says which is meant.
  const at = caretParagraph();
  const line = at === null ? -1 : parts.items.findLastIndex((item) => (item.paragraph ?? 0) <= at);
  return line < 0 ? null : line;
}

export function pickedPart(session: EditorSession): PickedPart | null {
  const { selection, inside, slideId } = session.state;
  const holder = inside.at(-1);
  const only = selection.length === 1 ? session.scope.find((element) => element.id === selection[0]) : undefined;
  if (only && !only.locked) {
    const parts = session.core.partItems(slideId, only);
    if (parts) return { element: only, parts, item: null, entered: false };
  }
  const element = holder === undefined ? undefined : findElement(session.slide.elements, holder);
  const parts = element && !element.locked ? session.core.partItems(slideId, element) : null;
  return element && parts ? { element, parts, item: itemAt(parts, selection), entered: true } : null;
}
