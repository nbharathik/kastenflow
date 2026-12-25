// "Customize" on a dashboard: a small popover to turn sections on and off and
// put them in order (drag a row by its grip, or use the arrows), with the usual
// set a click away. `extra` adds actions at the foot, such as hiding a
// project's home.

import { useRef, useState, type MouseEvent, type ReactNode } from "react";

import { useFlip } from "../../lib/flip";
import { IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { useReorder } from "../../ui/reorder";
import { Popup } from "../pages/page/Popup";
import { moved, sameList, toggled, type SectionDef } from "./sections";

interface CustomizeProps<Id extends string> {
  /** What is customized, e.g. "Project home". */
  label: string;
  defs: readonly SectionDef<Id>[];
  sections: readonly Id[];
  defaults: readonly Id[];
  onChange(next: Id[]): void;
  extra?: ReactNode;
  /** Where there are two columns: the one each section stands in, and how to put it in the other. */
  columns?: { of(id: Id): "main" | "side"; put(id: Id, column: "main" | "side"): void; moved: boolean; reset(): void };
  /** The words of the button that puts the usual set back. */
  resetLabel?: string;
}

export function Customize<Id extends string>({ label, defs, sections, defaults, onChange, extra, columns, resetLabel = "Reset to the usual" }: CustomizeProps<Id>) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const zoneOf = (id: Id) => (columns ? columns.of(id) : (defs.find((d) => d.id === id)?.zone ?? "main"));
  // Shown sections in their order, the main column's and then the side's.
  const arranged = [...sections.filter((id) => zoneOf(id) !== "side"), ...sections.filter((id) => zoneOf(id) === "side")];
  const columnOf = (id: Id) => arranged.filter((other) => zoneOf(other) === zoneOf(id));
  // Let go among the other column's, it goes to that end of its own: past a section of the other one nothing would be seen to move.
  const land = (id: Id, to: Id): Id => (zoneOf(to) === zoneOf(id) ? to : zoneOf(id) === "side" ? columnOf(id)[0]! : columnOf(id).at(-1)!);
  // While one is dragged only this list shows the new order.
  const { order, held, press } = useReorder(list, arranged, (id, to) => onChange(moved(sections, id as Id, land(id as Id, to as Id))));
  useFlip(list, order.join(" "));
  // Then the rest as defs has them.
  const rows = [...order.map((id) => defs.find((d) => d.id === id)!).filter(Boolean), ...defs.filter((d) => !sections.includes(d.id))];
  // One place in its own column.
  const beside = (id: Id, step: 1 | -1): Id | undefined => {
    const column = columnOf(id);
    return column[column.indexOf(id) + step];
  };
  const shift = (event: MouseEvent<HTMLButtonElement>, id: Id, to: Id | undefined) => {
    if (to === undefined) return;
    const pair = event.currentTarget.parentElement;
    onChange(moved(sections, id, to));
    // At the end of the column the button pressed is off: the keyboard goes on at the other one.
    requestAnimationFrame(() => {
      if (pair && !pair.querySelector("button:focus:not(:disabled)")) pair.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    });
  };
  return (
    <span className="relative inline-flex">
      <IconButton ref={button} icon="sliders" label={`Customize ${label.toLowerCase()}`} size="sm" active={open} onClick={() => setOpen((o) => !o)} />
      {open && (
        <Popup label={`Customize ${label.toLowerCase()}`} anchor={button} onClose={() => setOpen(false)} className="kasten-dash-customize">
          <p className="kasten-dash-customize-title">{label}: show and arrange</p>
          <ul ref={list} className="relative">
            {rows.map((def) => {
              const on = sections.includes(def.id);
              const [above, below] = [beside(def.id, -1), beside(def.id, 1)];
              return (
                <li
                  key={def.id}
                  className={`${on ? "is-on" : ""}${held === def.id ? " is-held" : ""}`}
                  data-order={on ? def.id : undefined}
                  data-flip={held === def.id ? undefined : def.id}
                  onPointerDown={(event) => on && !(event.target as Element).closest(".kasten-dash-customize-move") && press(event, def.id)}
                >
                  <span className="kasten-dash-customize-grip" aria-hidden="true">
                    {on && <Icon name="grip" className="size-3.5" />}
                  </span>
                  <label title={def.hint}>
                    <input type="checkbox" checked={on} onChange={() => onChange(toggled(sections, def.id, defs))} />
                    <Icon name={def.icon} className="size-[15px] text-muted" />
                    <span className="min-w-0 flex-1 truncate text-13 font-medium">{def.label}</span>
                    {def.zone === "side" && !columns && (
                      <span aria-hidden="true" className="text-11 text-faint">
                        Side
                      </span>
                    )}
                  </label>
                  {on && (
                    <span className="kasten-dash-customize-move">
                      {columns && <ColumnButton label={def.label} column={columns.of(def.id)} onPut={(column) => columns.put(def.id, column)} />}
                      <IconButton icon="chevron-up" label={`Move ${def.label} up`} size="sm" disabled={above === undefined} onClick={(event) => shift(event, def.id, above)} />
                      <IconButton icon="chevron-down" label={`Move ${def.label} down`} size="sm" disabled={below === undefined} onClick={(event) => shift(event, def.id, below)} />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="kasten-dash-customize-foot">
            <button type="button" className="ui-btn is-quiet is-sm" disabled={sameList(sections, defaults) && !columns?.moved} onClick={() => (columns ? columns.reset() : onChange([...defaults]))}>
              {resetLabel}
            </button>
            {extra}
          </div>
        </Popup>
      )}
    </span>
  );
}

/** Puts a section in the other column: "Wide" is the main one, "Narrow" the slim one beside it. */
function ColumnButton({ label, column, onPut }: { label: string; column: "main" | "side"; onPut(column: "main" | "side"): void }) {
  const other = column === "main" ? "side" : "main";
  return <IconButton icon={column === "main" ? "panel" : "expand"} label={other === "main" ? `Put ${label} in the wide column` : `Put ${label} in the narrow column`} size="sm" onClick={() => onPut(other)} />;
}
