// Picks a language: a field to search in, over the common languages by their own names. The first row names none.

import "../overlays/overlays.css";

import { useMemo, useState } from "react";

import { findLanguages } from "../../export/languages";
import { Icon } from "../../../ui/Icon";
import { Modal } from "../../../ui/Modal";

interface Props {
  /** "Language of this page". */
  label: string;
  /** What is picked now; null for none. */
  value: string | null;
  /** The row that names none: "Same as the vault". */
  none: { label: string; detail?: string };
  onPick(language: string | null): void;
  onClose(): void;
}

interface Row {
  tag: string | null;
  label: string;
  detail: string;
}

export function LanguagePicker({ label, value, none, onPick, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const rows = useMemo<Row[]>(() => {
    const found = findLanguages(query, value).map((one) => ({ tag: one.tag, label: one.own, detail: one.english === one.own ? "" : one.english }));
    return query.trim() ? found : [{ tag: null, label: none.label, detail: none.detail ?? "" }, ...found];
  }, [query, value, none.label, none.detail]);
  const picked = rows.findIndex((row) => row.tag?.toLowerCase() === value?.toLowerCase());
  const current = Math.min(selected ?? Math.max(picked, 0), Math.max(rows.length - 1, 0));

  const pick = (row: Row) => {
    onClose();
    if (row.tag !== value) onPick(row.tag);
  };
  const go = (to: number) => {
    const at = Math.max(0, Math.min(to, rows.length - 1));
    setSelected(at);
    document.getElementById(`language-${at}`)?.scrollIntoView({ block: "nearest" });
  };

  return (
    <Modal plain label={label} onClose={onClose} className="kasten-palette">
      <input
        autoFocus
        className="kasten-palette-input"
        placeholder="Find a language…"
        role="combobox"
        aria-label={label}
        aria-expanded="true"
        aria-controls="languages"
        aria-activedescendant={rows.length > 0 ? `language-${current}` : undefined}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setSelected(e.target.value.trim() ? 0 : null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          else if (e.key === "ArrowDown") go(current + 1);
          else if (e.key === "ArrowUp") go(current - 1);
          else if (e.key === "Enter" && rows[current]) pick(rows[current]);
          else return;
          e.preventDefault();
        }}
      />
      <div id="languages" className="kasten-palette-list" role="listbox" aria-label="Languages">
        {rows.length === 0 && <p className="kasten-palette-empty">No language is called that.</p>}
        {rows.map((row, i) => (
          <button
            key={row.tag ?? ""}
            id={`language-${i}`}
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={i === current}
            className="kasten-palette-row"
            onMouseMove={() => setSelected(i)}
            onClick={() => pick(row)}
          >
            <span className="kasten-palette-icon" aria-hidden="true">
              {i === picked && <Icon name="check" className="size-4" />}
            </span>
            <span className="kasten-palette-text">
              <span className="kasten-palette-label" lang={row.tag ?? undefined}>
                {row.label}
              </span>
              <span className="kasten-palette-detail">{row.detail}</span>
            </span>
            {i === picked && <span className="sr-only">, picked</span>}
          </button>
        ))}
      </div>
    </Modal>
  );
}
