import "./inputs.css";

import { memo, useId, type KeyboardEvent } from "react";

import { DateField } from "../../../../ui/DateField";
import { one, pick } from "../../model/table";
import type { Part } from "../../model/types";
import { useWidget, type PartProps } from "../host";
import { numberIn, useTyped } from "./typed";

/** A number, words or a day to type. */
export const FieldPart = memo(function FieldPart({ part }: PartProps) {
  const { host } = useWidget();
  const id = useId();
  const type = pick(part, "type");
  const name = part.title || "Field";
  return (
    <div className="kasten-w-row is-control">
      {part.title && (
        <label htmlFor={id} className="kasten-w-label">
          {part.title}
        </label>
      )}
      <div className="kasten-w-field" data-type={type}>
        {type === "day" ? (
          <DateField id={id} label={name} value={one(part, "value") ?? ""} placeholder={one(part, "hint") || undefined} disabled={!host.editable} onChange={(value) => host.change(part.path, { value })} />
        ) : (
          <Typed id={id} name={name} part={part} number={type !== "text"} />
        )}
      </div>
    </div>
  );
});

/** Every letter goes into the widget as it is typed, so nothing is lost however the field is left. */
function Typed({ id, name, part, number }: { id: string; name: string; part: Part; number: boolean }) {
  const { host } = useWidget();
  const unit = one(part, "unit");
  const { text, type, leave } = useTyped(one(part, "value") ?? "", (value) => host.change(part.path, { value: value || null }, { gather: true }));
  const read = numberIn(text);
  const unread = number && text.trim() !== "" && read === null;

  const onKeyDown = (event: KeyboardEvent) => {
    const way = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
    if (!number || !way || unread || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    type(String(Number(((read ?? 0) + way * (event.shiftKey ? 10 : 1)).toFixed(10))));
  };
  return (
    <>
      <input
        id={id}
        className="ui-field"
        autoComplete="off"
        inputMode={number ? "decimal" : undefined}
        aria-label={unit ? `${name}, ${unit}` : name}
        aria-invalid={unread || undefined}
        title={unread ? "This is no number, so sums pass it over" : undefined}
        placeholder={one(part, "hint")}
        disabled={!host.editable}
        value={text}
        onChange={(event) => type(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={leave}
      />
      {unit && (
        <span className="kasten-w-unit" aria-hidden="true">
          {unit}
        </span>
      )}
    </>
  );
}
