// The panel a filter is made and changed in: a property, a condition and,
// where the condition needs one, a value. A new one is added with its button;
// one that is there is changed as the fields are.

import { useEffect, useRef, useState, type RefObject } from "react";

import type { ViewFilter } from "../../../lib/vault/types";
import { Button } from "../../../ui/Button";
import { Dropdown } from "../../library/Dropdown";
import { filterOf, opLabel, opsFor, typedOf, valueFieldOf, type Field, type Op } from "../filter/conditions";
import { ValueField } from "../filter/ValueField";
import { Panel } from "./Panel";

/** Typing is saved with the view once it pauses this long. */
const PAUSE_MS = 350;

/** A filter being filled in: its value as it is typed or chosen. */
interface Draft {
  key: string;
  op: Op;
  value: string;
}

/** The filter as it is now. What a newer version of the app wrote beside it is kept while it is on the same property. */
function keepRest(was: ViewFilter | undefined, next: ViewFilter): ViewFilter {
  if (was?.key !== next.key) return next;
  const kept = { ...was, ...next };
  if (!("value" in next)) delete kept.value;
  return kept;
}

interface Props {
  anchor: RefObject<HTMLElement | null>;
  align?: "left" | "right";
  fields: readonly Field[];
  /** The property a new filter begins with; else the first. */
  about?: string;
  /** The filter being changed; without it the panel adds one. */
  filter?: ViewFilter;
  /** Why it lets nothing through. */
  problem?: string | null;
  /** A filter to add, or what the one shown is now. */
  onFilter(next: ViewFilter): void;
  onRemove?(): void;
  onClose(): void;
}

export function FilterPanel({ anchor, align, fields, about, filter, problem, onFilter, onRemove, onClose }: Props) {
  const [raw, setRaw] = useState<Draft>(() => (filter ? { key: filter.key, op: filter.op, value: typedOf(filter) } : { key: about ?? fields[0]?.key ?? "title", op: "is", value: "" }));
  const fieldOf = (key: string) => fields.find((f) => f.key === key) ?? fields[0]!;
  const offered = (field: Field) => opsFor(field, filter?.key === field.key ? filter.op : undefined);
  /** A condition the property does not offer gives way to the first that it does. */
  const fitted = (draft: Draft): Draft => (offered(fieldOf(draft.key)).includes(draft.op) ? draft : { ...draft, op: offered(fieldOf(draft.key))[0]! });
  /** The filter a draft stands for, or null while its value is missing. */
  const made = (draft: Draft): ViewFilter | null => {
    const next = filterOf(fieldOf(draft.key), draft.op, draft.value);
    return next && keepRest(filter, next);
  };
  const draft = fitted(raw);
  const field = fieldOf(draft.key);
  const kind = valueFieldOf(field, draft.op);
  const ready = made(draft);

  const latest = useRef({ filter, onFilter });
  latest.current = { filter, onFilter };
  // What was typed and not saved yet; it is saved as the panel goes.
  const waiting = useRef<{ next: ViewFilter; timer: ReturnType<typeof setTimeout> } | null>(null);
  const save = () => {
    const next = waiting.current?.next;
    clearTimeout(waiting.current?.timer);
    waiting.current = null;
    if (next && JSON.stringify(next) !== JSON.stringify(latest.current.filter)) latest.current.onFilter(next);
  };
  const saveNow = useRef(save);
  saveNow.current = save;
  useEffect(() => () => saveNow.current(), []);

  const change = (patch: Partial<Draft>, typed = false) => {
    const next = fitted({ ...draft, ...patch });
    // A value that fits the new condition stays: "is before 2 October" becomes "is after 2 October".
    if (patch.op && valueFieldOf(field, next.op) !== kind && !made(next)) next.value = "";
    setRaw(next);
    if (!filter) return;
    const whole = made(next);
    clearTimeout(waiting.current?.timer);
    waiting.current = whole && { next: whole, timer: setTimeout(() => saveNow.current(), typed ? PAUSE_MS : 0) };
    if (!typed) save();
  };
  const finish = () => {
    if (!filter) {
      if (!ready) return;
      onFilter(ready);
    }
    onClose();
  };
  return (
    <Panel label={filter ? "Change the filter" : "Add a filter"} anchor={anchor} align={align} onClose={onClose} className="is-form">
      {problem && <p className="kasten-bar-note">{problem}</p>}
      <Dropdown label="Property" value={draft.key} options={fields.map((f) => ({ value: f.key, label: f.label }))} onChange={(key) => change({ key, value: "" })} />
      <Dropdown label="Condition" value={draft.op} options={offered(field).map((op) => ({ value: op, label: opLabel(op) }))} onChange={(op) => change({ op: op as Op })} />
      <ValueField field={field} op={draft.op} value={draft.value} onChange={(value) => change({ value }, kind === "text" || kind === "number")} onEnter={finish} />
      {filter ? (
        <Button
          tone="quiet"
          icon="trash"
          className="kasten-bar-panel-foot"
          onClick={() => {
            // What was still being typed goes with it.
            clearTimeout(waiting.current?.timer);
            waiting.current = null;
            onClose();
            onRemove?.();
          }}
        >
          Remove filter
        </Button>
      ) : (
        <Button tone="primary" disabled={!ready} onClick={finish}>
          Add filter
        </Button>
      )}
    </Panel>
  );
}
