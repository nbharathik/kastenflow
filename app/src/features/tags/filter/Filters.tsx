// A view's filters as chips. A click on a chip changes the filter, its cross
// takes it off, and "+ Filter" adds one, all in the same small form. A filter
// that lets nothing through is marked and says why.

import { useMemo, useRef, useState } from "react";

import type { NoteMeta, TagSchema, TagView, ViewFilter } from "../../../lib/vault/types";
import { Icon } from "../../../ui/Icon";
import { Dropdown } from "../../library/Dropdown";
import { Popup } from "../../pages/page/Popup";
import { useWorkspace } from "../../workspace/store";
import { titlesOf } from "../titles";
import { describe, fieldOf, fieldsOf, filterOf, opLabel, opsFor, typedOf, valueFieldOf, type Field, type Op } from "./conditions";
import { useKeepInside } from "./keep-inside";
import { ValueField } from "./ValueField";
import { whyNever } from "./why";

/** Why each filter of a view lets nothing through, or null for one that works. */
export function useFilterProblems(view: TagView, schema: TagSchema | null, rows: readonly NoteMeta[] | undefined): (string | null)[] {
  const notes = useWorkspace((s) => s.notes);
  return useMemo(() => {
    const filters = view.filter ?? [];
    if (!rows || filters.length === 0) return filters.map(() => null);
    const fields = fieldsOf(schema, view);
    const known = new Set(fields.map((f) => f.key));
    return whyNever({ filters, any: view.filter_mode === "any", fieldOf: (key) => fieldOf(fields, view, key), known: (key) => known.has(key), rows, notes, titles: titlesOf(notes) });
  }, [view, schema, rows, notes]);
}

interface FiltersProps {
  view: TagView;
  schema: TagSchema | null;
  problems: readonly (string | null)[];
  onChange(patch: Partial<TagView>): void;
}

export function FilterChips({ view, schema, problems, onChange }: FiltersProps) {
  const notes = useWorkspace((s) => s.notes);
  const fields = useMemo(() => fieldsOf(schema, view), [schema, view]);
  const filters = view.filter ?? [];
  return (
    <>
      {filters.map((f, i) => (
        <FilterChip
          key={`f${i}`}
          filter={f}
          words={describe(fieldOf(fields, view, f.key), f, notes)}
          problem={problems[i] ?? null}
          fields={fields}
          own={fieldOf(fields, view, f.key)}
          onChange={(next) => onChange({ filter: filters.map((g, j) => (j === i ? next : g)) })}
          onRemove={() => onChange({ filter: filters.filter((_, j) => j !== i) })}
        />
      ))}
      {filters.length > 1 && (
        <button
          type="button"
          className="kasten-tagdb-rule"
          aria-label={view.filter_mode === "any" ? "Notes match any filter; change to all" : "Notes match all filters; change to any"}
          onClick={() => onChange({ filter_mode: view.filter_mode === "any" ? "all" : "any" })}
        >
          {view.filter_mode === "any" ? "Match any" : "Match all"}
        </button>
      )}
    </>
  );
}

interface ChipProps {
  filter: ViewFilter;
  words: string;
  problem: string | null;
  fields: readonly Field[];
  own: Field;
  onChange(next: ViewFilter): void;
  onRemove(): void;
}

function FilterChip({ filter, words, problem, fields, own, onChange, onRemove }: ChipProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <span className="relative">
      <span className={`kasten-tagdb-rule${problem ? " is-off" : ""}`}>
        <button ref={button} type="button" aria-label={`Change the filter ${words}`} aria-expanded={open} title={problem ?? undefined} className="kasten-tagdb-rule-words" onClick={() => setOpen(!open)}>
          {problem && <Icon name="alert" className="size-3.5" />}
          <span>{words}</span>
          {problem && <span className="sr-only">. {problem}</span>}
        </button>
        <button type="button" aria-label={`Remove the filter ${words}`} onClick={onRemove}>
          ×
        </button>
      </span>
      {open && (
        <Popup label="Change the filter" anchor={button} onClose={() => setOpen(false)} className="kasten-tagdb-popup">
          {problem && <p className="kasten-tagdb-note">{problem}</p>}
          <FilterForm
            fields={fields.some((f) => f.key === own.key) ? fields : [own, ...fields]}
            filter={filter}
            done="Save"
            onDone={(next) => {
              // What a newer version of the app wrote beside these is kept while the filter is on the same property.
              onChange(next.key === filter.key ? keepRest(filter, next) : next);
              setOpen(false);
            }}
          />
        </Popup>
      )}
    </span>
  );
}

function keepRest(was: ViewFilter, next: ViewFilter): ViewFilter {
  const kept = { ...was, ...next };
  if (!("value" in next)) delete kept.value;
  return kept;
}

export function AddFilter({ view, schema, onAdd }: { view: TagView; schema: TagSchema | null; onAdd(filter: ViewFilter): void }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const fields = useMemo(() => fieldsOf(schema, view), [schema, view]);
  return (
    <span className="relative">
      <button ref={button} type="button" className="kasten-tagdb-add" onClick={() => setOpen(!open)}>
        + Filter
      </button>
      {open && (
        <Popup label="Add a filter" anchor={button} onClose={() => setOpen(false)} className="kasten-tagdb-popup">
          <FilterForm
            fields={fields}
            done="Add filter"
            onDone={(filter) => {
              onAdd(filter);
              // The keyboard goes back to the button that opened this.
              setOpen(false);
            }}
          />
        </Popup>
      )}
    </span>
  );
}

interface FormProps {
  fields: readonly Field[];
  /** The filter being changed; without it a new one. */
  filter?: ViewFilter;
  /** The button's word. */
  done: string;
  onDone(filter: ViewFilter): void;
}

/** Property, condition and value; the condition and the value fit the property. */
function FilterForm({ fields, filter, done, onDone }: FormProps) {
  const [key, setKey] = useState(filter?.key ?? fields[0]?.key ?? "title");
  const [op, setOp] = useState<Op>(filter?.op ?? "is");
  const [value, setValue] = useState(filter ? typedOf(filter) : "");
  const field = fields.find((f) => f.key === key) ?? fields[0]!;
  const offered = opsFor(field, filter?.key === key ? filter.op : undefined);
  // A condition the property does not offer gives way to the first that it does.
  const now: Op = offered.includes(op) ? op : offered[0]!;
  const made = filterOf(field, now, value);
  const finish = () => made && onDone(made);
  const button = useRef<HTMLButtonElement>(null);
  useKeepInside(button);
  return (
    <>
      <Dropdown
        label="Property"
        value={field.key}
        options={fields.map((f) => ({ value: f.key, label: f.label }))}
        onChange={(next) => {
          setKey(next);
          setValue("");
        }}
      />
      <Dropdown
        label="Condition"
        value={now}
        options={offered.map((o) => ({ value: o, label: opLabel(o) }))}
        onChange={(next) => {
          // A value that fits the new condition stays: "is before 2 October" becomes "is after 2 October".
          if (valueFieldOf(field, next as Op) !== valueFieldOf(field, now) && !filterOf(field, next as Op, value)) setValue("");
          setOp(next as Op);
        }}
      />
      <ValueField field={field} op={now} value={value} onChange={setValue} onEnter={finish} />
      <button ref={button} type="button" className="kasten-tagdb-button is-primary" disabled={!made} onClick={finish}>
        {done}
      </button>
    </>
  );
}
