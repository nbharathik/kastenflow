// The panel a filter is made and changed in: a property, a condition and,
// where the condition needs one, a value. A new one is added with its button;
// one that is there is changed as the fields are.

import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";

import type { ViewFilter } from "../../../lib/vault/types";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { Dropdown } from "../../library/Dropdown";
import { draftOf, filterOf, fitted, opsFor, valueKind, type Draft, type Field, type Op } from "./fields";
import { Panel } from "./Panel";

/** Typing is saved with the view once it pauses this long. */
const PAUSE_MS = 350;

interface Props {
  anchor: RefObject<HTMLElement | null>;
  align?: "left" | "right";
  fields: readonly Field[];
  /** The filter being changed; without it the panel adds one. */
  filter?: ViewFilter;
  /** A filter to add, or what the one shown is now. */
  onFilter(next: ViewFilter): void;
  onRemove?(): void;
  onClose(): void;
}

export function FilterPanel({ anchor, align, fields, filter, onFilter, onRemove, onClose }: Props) {
  const [raw, setRaw] = useState<Draft>(() => (filter ? draftOf(filter) : { key: fields[0]?.key ?? "title", op: "is", value: "" }));
  const def = fields.find((f) => f.key === raw.key)?.def;
  const draft = fitted(raw, def);
  const kind = valueKind(draft, def);
  const ready = filterOf(draft, def, filter);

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
    const next = { ...draft, ...patch };
    setRaw(next);
    if (!filter) return;
    const nextDef = fields.find((f) => f.key === next.key)?.def;
    const whole = filterOf(fitted(next, nextDef), nextDef, filter);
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
  // The keyboard goes back to the button that opened this: the same press must not open it again.
  const onEnter = (event: KeyboardEvent) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    finish();
  };

  return (
    <Panel label={filter ? "Change the filter" : "Add a filter"} anchor={anchor} align={align} onClose={onClose} className="is-form">
      <Dropdown label="Property" value={draft.key} options={fields.map((f) => ({ value: f.key, label: f.label }))} onChange={(key) => change({ key, value: "" })} />
      <Dropdown label="Condition" value={draft.op} options={opsFor(def).map((o) => ({ value: o.op, label: o.label }))} onChange={(op) => change({ op: op as Op })} />
      {kind === "options" && <Dropdown label="Value" value={draft.value} display={draft.value || "Choose…"} options={def!.options.map((o) => ({ value: o, label: o }))} onChange={(value) => change({ value })} />}
      {kind === "checkbox" && (
        <Dropdown
          label="Value"
          value={draft.value === "false" ? "false" : "true"}
          options={[
            { value: "true", label: "ticked" },
            { value: "false", label: "not ticked" },
          ]}
          onChange={(value) => change({ value })}
        />
      )}
      {kind === "day" && (
        // The first Enter settles the day, the second is for the panel.
        <span className="contents" onKeyDown={(event) => draft.value && onEnter(event)}>
          <DateField label="Value" words value={draft.value} onChange={(day) => change({ value: day ?? "" })} />
        </span>
      )}
      {(kind === "number" || kind === "text") && (
        <input className="kasten-bar-input" aria-label="Value" placeholder="Value" type={kind} step="any" value={draft.value} onChange={(event) => change({ value: event.target.value }, true)} onKeyDown={onEnter} />
      )}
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
