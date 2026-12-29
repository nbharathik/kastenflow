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
  /** It makes something new, so Enter takes it only once it was chosen. */
  makes?: boolean;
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
  const [selected, setSelected] = useState<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  // Where it is now cannot be picked, so the next row there is stands ready for Enter.
  const first = rows[0]?.here ? Math.max(0, rows.findIndex((row) => !row.here && !row.makes)) : 0;
  const current = Math.min(selected ?? first, Math.max(0, rows.length - 1));
  // The arrows can go past what is in view. The pointer cannot, so it moves nothing.
  const byKeys = useRef(false);
  const step = (to: number) => {
    byKeys.current = true;
    setSelected(Math.max(0, Math.min(to, rows.length - 1)));
  };
  const pick = (row: Row | undefined) => row && !row.here && onPick(row);

  // What was typed while this was still loading comes first.
  const early = useRef(onQuery);
  useLayoutEffect(() => {
    const typed = takeTyped();
    if (typed) early.current(typed);
  }, []);
  useEffect(() => {
    if (byKeys.current) list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest" });
    byKeys.current = false;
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
          setSelected(null);
        }}
        onKeyDown={(e) => {
          // Enter that ends a composed word is the keyboard's, not a choice.
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape") onClose();
          else if (e.key === "ArrowDown") step(current + 1);
          else if (e.key === "ArrowUp") step(current - 1);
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
