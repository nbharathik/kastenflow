// The five highlight colours in a row, as one choice: one Tab stop, the arrows
// move and choose.

import { useRef, type KeyboardEvent } from "react";

import { COLOR_NAMES, HIGHLIGHT_COLORS } from "../sources/colors";
import type { HighlightColor } from "../../lib/vault/source-types";

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** `onPick` says whether an arrow passes over the colour, which another may follow at once. */
export function ColorRow({ value, onPick }: { value: HighlightColor; onPick(color: HighlightColor, passing: boolean): void }) {
  const row = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    const step = STEP[event.key];
    if (!step || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const next = (HIGHLIGHT_COLORS.indexOf(value) + step + HIGHLIGHT_COLORS.length) % HIGHLIGHT_COLORS.length;
    row.current?.querySelectorAll<HTMLElement>("button")[next]?.focus();
    onPick(HIGHLIGHT_COLORS[next]!, true);
  };
  return (
    <div ref={row} className="kasten-hl-colors" role="radiogroup" aria-label="Colour" onKeyDown={onKeyDown}>
      {HIGHLIGHT_COLORS.map((color) => (
        <button key={color} type="button" role="radio" aria-checked={value === color} aria-label={COLOR_NAMES[color]} title={COLOR_NAMES[color]} tabIndex={value === color ? 0 : -1} className={`kasten-hl-swatch is-${color}`} onClick={() => onPick(color, false)} />
      ))}
    </div>
  );
}
