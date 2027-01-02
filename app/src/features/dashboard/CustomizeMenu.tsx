// What opens from "Customize" on a dashboard: its sections to turn on and off
// and to put in order, by the grip or by the arrows.

import { useRef, useState, type MouseEvent, type RefObject } from "react";

import { useFlip } from "../../lib/flip";
import { IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { useReorder } from "../../ui/reorder";
import { Popup } from "../pages/page/Popup";
import type { CustomizeProps } from "./Customize";
import { moved, sameList, toggled } from "./sections";

interface CustomizeMenuProps extends CustomizeProps<string> {
  anchor: RefObject<HTMLElement | null>;
  onClose(): void;
}

/** The choice as it was last made, also while it is being saved: a second press
 * goes on from the first, and the saves are made one after the other. */
function useAhead<Id extends string>(saved: readonly Id[], save: CustomizeProps<Id>["onChange"]): [readonly Id[], (next: Id[]) => void] {
  const [ahead, setAhead] = useState<readonly Id[] | null>(null);
  const last = useRef<Promise<unknown> | null>(null);
  const choose = (next: Id[]) => {
    const saving = last.current ? last.current.then(() => save(next)) : save(next);
    if (!saving) return;
    setAhead(next);
    const done: Promise<unknown> = saving
      .catch(() => {}) // Whoever saves has said why it could not; the list goes back to what is saved.
      .then(() => {
        if (last.current !== done) return;
        last.current = null;
        setAhead(null);
      });
    last.current = done;
  };
  return [ahead ?? saved, choose];
}

export function CustomizeMenu({ label, defs, sections: saved, defaults, onChange: save, extra, lead, columns, resetLabel = "Reset to the usual", anchor, onClose }: CustomizeMenuProps) {
  const [sections, onChange] = useAhead(saved, save);
  const list = useRef<HTMLUListElement>(null);
  const zoneOf = (id: string) => (columns ? columns.of(id) : (defs.find((d) => d.id === id)?.zone ?? "main"));
  // Shown sections in their order, the main column's and then the side's.
  const arranged = [...sections.filter((id) => zoneOf(id) !== "side"), ...sections.filter((id) => zoneOf(id) === "side")];
  const columnOf = (id: string) => arranged.filter((other) => zoneOf(other) === zoneOf(id));
  // Let go among the other column's, it goes to that end of its own: past a section of the other one nothing would be seen to move.
  const land = (id: string, to: string) => (zoneOf(to) === zoneOf(id) ? to : zoneOf(id) === "side" ? columnOf(id)[0]! : columnOf(id).at(-1)!);
  // While one is dragged only this list shows the new order.
  const { order, held, press } = useReorder(list, arranged, (id, to) => onChange(moved(sections, id, land(id, to))));
  useFlip(list, order.join(" "));
  // One place in its own column.
  const beside = (id: string, step: 1 | -1): string | undefined => {
    const column = columnOf(id);
    return column[column.indexOf(id) + step];
  };
  const shift = (event: MouseEvent<HTMLButtonElement>, id: string, to: string | undefined) => {
    if (to === undefined) return;
    const pair = event.currentTarget.parentElement;
    onChange(moved(sections, id, to));
    // At the end of the column the button pressed is off: the keyboard goes on at the other one.
    requestAnimationFrame(() => {
      if (pair && !pair.querySelector("button:focus:not(:disabled)")) pair.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    });
  };
  // Then the rest as defs has them.
  const rows = [...order.map((id) => defs.find((d) => d.id === id)!).filter(Boolean), ...defs.filter((d) => !sections.includes(d.id))];
  return (
    <Popup label={`Customize ${label.toLowerCase()}`} anchor={anchor} onClose={onClose} className="kasten-dash-customize">
      {lead}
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
  );
}

/** Puts a section in the other column: "Wide" is the main one, "Narrow" the slim one beside it. */
function ColumnButton({ label, column, onPut }: { label: string; column: "main" | "side"; onPut(column: "main" | "side"): void }) {
  const other = column === "main" ? "side" : "main";
  return <IconButton icon={column === "main" ? "panel" : "expand"} label={other === "main" ? `Put ${label} in the wide column` : `Put ${label} in the narrow column`} size="sm" onClick={() => onPut(other)} />;
}
