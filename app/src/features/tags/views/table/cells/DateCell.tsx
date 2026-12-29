// Date and checkbox cells. A date reads as "2 Oct 2026" and edits with the
// app's date field (ui/DateField.tsx): typed or picked, Enter saves, Escape
// leaves an unsaved change. A checkbox toggles on click or Space.

import { useRef } from "react";

import { DateField, type DateLeave } from "../../../../../ui/DateField";
import { asText, isChecked } from "../../../../panel/properties/values";
import type { Move } from "../context";
import { readableDate } from "../format";
import type { TypeCellProps } from "./types";

export function DateCell({ value, editing, seed, label, save, finish }: TypeCellProps) {
  if (editing) return <DateInput value={value} seed={seed} label={label} save={save} finish={finish} />;
  const text = readableDate(value);
  return text ? <span className="kasten-table-text">{text}</span> : null;
}

const MOVES: Record<DateLeave, Move> = { enter: null, pick: null, escape: null, blur: null, next: "next", previous: "prev" };

function DateInput({ value, seed, label, save, finish }: Pick<TypeCellProps, "value" | "seed" | "label" | "save" | "finish">) {
  const closed = useRef(false);
  const close = (how: DateLeave) => {
    if (closed.current) return;
    closed.current = true;
    finish(MOVES[how], how !== "blur");
  };
  return (
    <DateField
      autoFocus
      time
      value={asText(value)}
      seed={seed}
      label={label}
      className="kasten-table-input"
      onChange={save}
      onLeave={close}
    />
  );
}

export function CheckCell({ value, label, save }: TypeCellProps) {
  const checked = isChecked(value);
  return (
    <input
      type="checkbox"
      className="kasten-table-check"
      aria-label={label}
      checked={checked}
      // Keys stay with the grid: Space toggles through it.
      tabIndex={-1}
      onMouseDown={(e) => e.preventDefault()}
      onChange={() => save(!checked)}
    />
  );
}
