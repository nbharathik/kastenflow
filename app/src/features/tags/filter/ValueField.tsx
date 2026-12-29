// The value beside a filter's condition, in the field that fits it: a day (or
// a word such as "this week"), a choice, a page, a number, ticked or not.

import { useRef, useState, type KeyboardEvent } from "react";

import { DateField } from "../../../ui/DateField";
import { Dropdown } from "../../library/Dropdown";
import { NotePicker } from "../../panel/properties/list-fields";
import { relatedNote } from "../../panel/links/related";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { choicesOf, valueFieldOf, type Field, type Op } from "./conditions";

interface ValueFieldProps {
  field: Field;
  op: Op;
  value: string;
  onChange(value: string): void;
  /** Enter in a field that is done with it. */
  onEnter(): void;
}

const NONE: ReadonlySet<string> = new Set();

export function ValueField({ field, op, value, onChange, onEnter }: ValueFieldProps) {
  const notes = useWorkspace((s) => s.notes);
  const enter = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    onEnter();
  };
  const kind = valueFieldOf(field, op);
  switch (kind) {
    case "none":
      return null;
    case "choice": {
      const choices = choicesOf(field, notes);
      return <Dropdown label="Value" value={value} display={choices.find((c) => c.value === value)?.label ?? (value || "Choose…")} options={choices} onChange={onChange} />;
    }
    case "ticked":
      return (
        <Dropdown
          label="Value"
          value={value === "false" ? "false" : "true"}
          options={[
            { value: "true", label: "ticked" },
            { value: "false", label: "not ticked" },
          ]}
          onChange={onChange}
        />
      );
    case "day":
      return (
        // The first Enter settles the day, the second is for the filter.
        <span className="contents" onKeyDown={(e) => value && enter(e)}>
          <DateField label="Value" words value={value} onChange={(day) => onChange(day ?? "")} className="kasten-tagdb-value" />
        </span>
      );
    case "note":
      return <NoteValue value={value} onChange={onChange} />;
    default:
      return <input aria-label="Value" className="kasten-bar-input" type={kind === "number" ? "number" : "text"} step="any" value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={enter} />;
  }
}

/** The page a relation is filtered by, kept by its id. */
function NoteValue({ value, onChange }: { value: string; onChange(value: string): void }) {
  const notes = useWorkspace((s) => s.notes);
  const [picking, setPicking] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const note = value ? relatedNote(notes, value) : undefined;
  const shown = note ? titleOf(note) : value || "Choose a page…";
  return (
    <span className="kasten-picker-anchor">
      <button ref={button} type="button" className="kasten-tagdb-button" aria-label={`Value: ${shown}`} aria-expanded={picking} onClick={() => setPicking(!picking)}>
        <span className="truncate">{shown}</span>
      </button>
      {picking && (
        <NotePicker
          anchor={button}
          notes={notes}
          exclude={NONE as Set<string>}
          onClose={() => setPicking(false)}
          onPick={(picked) => {
            setPicking(false);
            onChange(picked.id ?? picked.path);
          }}
        />
      )}
    </span>
  );
}
