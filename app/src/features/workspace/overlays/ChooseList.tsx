import "./palette/field.css";
import "./palette/picker.css";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { takeTyped } from "../../../shell/held-typing";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { Modal } from "../../../ui/Modal";

export interface ChoiceRow {
  key: string;
  icon: string;
  label: string;
  detail: string;
  /** Nothing to pick: it is there to say where the note is now. */
  here?: boolean;
}

interface Props<Row extends ChoiceRow> {
  /** The dialog's name, e.g. "Move to". */
  label: string;
  placeholder: string;
  /** What the list is called for a screen reader. */
  listLabel: string;
  query: string;
  onQuery(query: string): void;
  rows: readonly Row[];
  /** Said above the rows, or in their place. */
  note?: string | null;
  onPick(row: Row): void;
  onClose(): void;
}

/** A field with a list under it: type to filter, the arrows and Enter pick, Escape leaves. "Move to" and the page picker are both this. */
export function ChooseList<Row extends ChoiceRow>({ label, placeholder, listLabel, query, onQuery, rows, note, onPick, onClose }: Props<Row>) {
  const [selected, setSelected] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const current = Math.min(selected, Math.max(0, rows.length - 1));
  const pick = (row: Row | undefined) => row && !row.here && onPick(row);

  // What was typed while this was still loading comes first.
  const early = useRef(onQuery);
  useLayoutEffect(() => {
    const typed = takeTyped();
    if (typed) early.current(typed);
  }, []);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [current]);

  return (
    <Modal plain label={label} onClose={onClose} className="kasten-palette">
      <input
        autoFocus
        className="kasten-palette-input"
        placeholder={placeholder}
        aria-label={label}
        aria-controls={`${id}-list`}
        aria-activedescendant={rows.length > 0 ? `${id}-${current}` : undefined}
        value={query}
        onChange={(e) => {
          onQuery(e.target.value);
          setSelected(0);
        }}
        onKeyDown={(e) => {
          // Enter that ends a composed word is the keyboard's, not a choice.
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape") onClose();
          else if (e.key === "ArrowDown") setSelected(Math.min(current + 1, rows.length - 1));
          else if (e.key === "ArrowUp") setSelected(Math.max(current - 1, 0));
          else if (e.key === "Enter") {
            // Only from a list that is drawn for what the field says now.
            if (e.currentTarget.value === query) pick(rows[current]);
          } else return;
          e.preventDefault();
        }}
      />
      <div ref={list} id={`${id}-list`} className="kasten-palette-list" role="listbox" aria-label={listLabel}>
        {note && <p className="kasten-palette-empty">{note}</p>}
        {rows.map((row, i) => (
          <button
            key={row.key}
            id={`${id}-${i}`}
            type="button"
            role="option"
            aria-selected={i === current}
            disabled={row.here}
            className="kasten-palette-row"
            onMouseMove={() => setSelected(i)}
            onClick={() => pick(row)}
          >
            <span className="kasten-palette-icon" aria-hidden="true">
              <IconOrEmoji icon={row.icon} />
            </span>
            <span className="kasten-palette-text">
              <span className="kasten-palette-label">{row.label}</span>
              <span className="kasten-palette-detail">{row.detail}</span>
            </span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
