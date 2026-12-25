// The field of each kind of property. A field tells every key at once, so
// that what is typed is kept from the first letter on; what it means is read
// when the entry is added (entry.ts).

import { useLayoutEffect, useRef, useState } from "react";

import type { PropDef } from "../../lib/vault/types";
import { DateField } from "../../ui/DateField";
import type { Answer } from "./entry";
import { PickField } from "./PickField";

export interface FieldProps {
  id: string;
  def: PropDef;
  answer: Answer;
  onChange(change: Answer): void;
  aria: { "aria-invalid"?: true; "aria-describedby"?: string; "aria-required"?: true };
}

export function Field(props: FieldProps) {
  switch (props.def.type) {
    case "select":
    case "multi_select":
    case "relation":
      return <PickField {...props} />;
    case "date":
      return <DayField {...props} />;
    case "checkbox":
      return <TickField {...props} />;
    default:
      return <LineField {...props} />;
  }
}

function LineField({ id, def, answer, onChange, aria }: FieldProps) {
  const number = def.type === "number";
  return (
    <input
      id={id}
      type="text"
      inputMode={number ? "decimal" : def.type === "url" ? "url" : undefined}
      autoComplete="off"
      spellCheck={number || def.type === "url" ? false : undefined}
      className="ui-field"
      {...aria}
      value={typeof answer.value === "string" ? answer.value : ""}
      placeholder={def.type === "url" ? "https://" : undefined}
      onChange={(event) => onChange({ value: event.target.value })}
    />
  );
}

function TickField({ id, def, answer, onChange, aria }: FieldProps) {
  return (
    <label className="kasten-form-tick">
      <input id={id} type="checkbox" {...aria} checked={answer.value === true} onChange={(event) => onChange({ value: event.target.checked })} />
      <span>{def.key}</span>
    </label>
  );
}

const nothing = () => {};

function DayField({ id, def, answer, onChange, aria }: FieldProps) {
  // Typed before and not settled: the field goes on from it.
  const [seed] = useState(answer.text ?? null);
  return (
    <div
      className="contents"
      // The panel under the field is drawn elsewhere, but its events come by here.
      onInput={(event) => {
        const field = event.target as HTMLInputElement;
        if (field.id !== id) return;
        onChange(field.value.trim() ? { text: field.value } : { value: undefined, text: undefined });
      }}
      onKeyDownCapture={(event) => {
        if (event.key === "Escape") onChange({ text: undefined });
      }}
    >
      <DateField id={id} label={def.key} time value={typeof answer.value === "string" ? answer.value : ""} seed={seed} placeholder="2 oct, tomorrow" describedBy={aria["aria-describedby"]} invalid={aria["aria-invalid"]} required={aria["aria-required"]} onUnread={nothing} onChange={(value) => onChange({ value: value ?? undefined, text: undefined })} />
    </div>
  );
}

/** The page's text: grows with what is written, up to a third of the window. */
export function TextField({ id, value, onChange, aria }: { id: string; value: string; onChange(value: string): void; aria: FieldProps["aria"] }) {
  const area = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return <textarea ref={area} id={id} rows={3} className="ui-field kasten-form-text" {...aria} value={value} onChange={(event) => onChange(event.target.value)} />;
}
