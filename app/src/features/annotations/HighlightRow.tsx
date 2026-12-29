// A highlight in a narrow list, the same beside a PDF and in a page's Details:
// its colour at the edge, its words, its comment, and where it is.

import "../sources/colors.css";
import "./highlight-row.css";

import { memo, type DragEvent, type ReactNode } from "react";

import type { HighlightColor } from "../../lib/vault/source-types";
import { Row } from "../../ui/Row";
import { COLOR_NAMES, HIGHLIGHT_COLORS } from "../sources/colors";

/** A row's height in a long list, where only the rows in view are drawn. */
export const LONG_ROW = 104;
/** Longer lists draw only what is in view (ui/RowWindow.tsx). */
export const MANY_ROWS = 80;
/** Fewer than this are seen at a glance: no filter. */
const SOME = 6;

interface Props {
  id: string;
  text: string;
  color: HighlightColor;
  comment: string | null;
  /** Its page and whether it has a card: "Page 3 · Card". */
  place?: string;
  /** Something under it that can be pressed. */
  children?: ReactNode;
  onDrag?(event: DragEvent, id: string): void;
}

export const HighlightRow = memo(function HighlightRow({ id, text, color, comment, place, children, onDrag }: Props) {
  return (
    <Row
      id={id}
      title={text}
      className={`kasten-hl-row is-${color}`}
      draggable={onDrag !== undefined}
      onDragStart={onDrag && ((event) => onDrag(event, id))}
      detail={
        <>
          {comment && <span className="kasten-hl-row-comment">{comment}</span>}
          {place && <span className="kasten-hl-row-place">{place}</span>}
          <span className="sr-only">{COLOR_NAMES[color]}</span>
          {children}
        </>
      }
    />
  );
});

/** The colours that are there, to show only some of them. Nothing while there are few highlights or one colour. */
export function ColorFilter({ colors, only, onOnly }: { colors: readonly HighlightColor[]; only: ReadonlySet<HighlightColor>; onOnly(next: ReadonlySet<HighlightColor>): void }) {
  const there = new Set(colors);
  if (only.size === 0 && (colors.length < SOME || there.size < 2)) return null;
  return (
    <div className="kasten-hl-filter" role="group" aria-label="Show only these colours">
      {HIGHLIGHT_COLORS.filter((c) => there.has(c) || only.has(c)).map((color) => (
        <button
          key={color}
          type="button"
          aria-pressed={only.has(color)}
          aria-label={COLOR_NAMES[color]}
          title={only.has(color) ? `${COLOR_NAMES[color]}: shown` : `Only ${COLOR_NAMES[color].toLowerCase()}`}
          className={`kasten-hl-swatch is-${color}`}
          onClick={() => {
            const next = new Set(only);
            if (!next.delete(color)) next.add(color);
            onOnly(next);
          }}
        />
      ))}
    </div>
  );
}
