import type { JSX } from "react";

import { keysOf } from "../commands/index.ts";
import type { CanvasToolProps } from "../tools/CanvasTools.tsx";
import { IconButton } from "../ui/Button.tsx";
import { useEditor } from "../useEditor.ts";
import { addItem, notePage, removeItem } from "./change.ts";
import "./grow.css";
import { pickedPart } from "./part.ts";

/** How far the middle of a button stands from the part, in pixels: clear of the handles on its frame. */
const CLEAR = 22;

/**
 * A plus at the end of the part that is picked, and a minus at the item picked in one. They are drawn over the page like the handles,
 * so they are in no thumbnail and no export. A part that is full, or whose items no longer stand evenly, has no plus.
 */
export function GrowLayer({ session, ui, zoom }: CanvasToolProps): JSX.Element | null {
  useEditor(session);
  const part = pickedPart(session);
  if (!part) return null;
  const { parts, item, entered } = part;
  const { end } = parts;
  const place = item === null ? undefined : parts.items[item];
  const width = session.deck.size.w * zoom;
  const height = session.deck.size.h * zoom;
  // Kept on the page, however near its edge the part ends.
  const at = (x: number, y: number) => ({ left: Math.min(Math.max(x, 14), width - 14), top: Math.min(Math.max(y, 14), height - 14) });
  return (
    // A press on a button is the button's, wherever on it: the slide would take it for one on empty space.
    <div className="ks-grow" onPointerDown={(event) => event.stopPropagation()} ref={(node) => void (node?.parentElement && notePage(ui, node.parentElement))}>
      {end && !entered ? (
        <IconButton
          icon="plus"
          label="Add an item"
          keys={keysOf("part.add-item")}
          className="ks-grow-btn"
          data-selbar=""
          tabIndex={-1}
          style={at(end.x * zoom + (end.down ? 0 : CLEAR), end.y * zoom + (end.down ? CLEAR : 0))}
          onClick={() => addItem(session, ui)}
        />
      ) : null}
      {place && place.paragraph == null && parts.canRemove ? (
        <IconButton
          icon="minus"
          label="Remove this item"
          keys={keysOf("part.remove-item")}
          className="ks-grow-btn"
          data-selbar=""
          tabIndex={-1}
          style={at((place.x + place.w) * zoom, place.y * zoom - CLEAR)}
          onClick={() => removeItem(session, ui)}
        />
      ) : null}
    </div>
  );
}
