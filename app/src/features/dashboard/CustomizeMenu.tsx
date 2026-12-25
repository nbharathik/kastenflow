// What opens from "Customize" on a dashboard: its sections to turn on and off
// and to put in order, by the grip or by the arrows.

import { useRef, type RefObject } from "react";

import { useFlip } from "../../lib/flip";
import { IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { useReorder } from "../../ui/reorder";
import { Popup } from "../pages/page/Popup";
import type { CustomizeProps } from "./Customize";
import { moved, sameList, shifted, toggled } from "./sections";

interface CustomizeMenuProps extends CustomizeProps<string> {
  anchor: RefObject<HTMLElement | null>;
  onClose(): void;
}

export function CustomizeMenu({ label, defs, sections, defaults, onChange, extra, columns, resetLabel = "Reset to the usual", anchor, onClose }: CustomizeMenuProps) {
  const list = useRef<HTMLUListElement>(null);
  // While one is dragged only this list shows the new order.
  const { order, held, press } = useReorder(list, sections, (id, to) => onChange(moved(sections, id, to)));
  useFlip(list, order.join(" "));
  // Shown sections first, in their order, then the rest as defs has them.
  const rows = [...order.map((id) => defs.find((d) => d.id === id)!).filter(Boolean), ...defs.filter((d) => !sections.includes(d.id))];
  return (
    <Popup label={`Customize ${label.toLowerCase()}`} anchor={anchor} onClose={onClose} className="kasten-dash-customize">
      <p className="kasten-dash-customize-title">{label}: show and arrange</p>
      <ul ref={list} className="relative">
        {rows.map((def) => {
          const on = sections.includes(def.id);
          const at = sections.indexOf(def.id);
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
                  <IconButton icon="chevron-up" label={`Move ${def.label} up`} size="sm" disabled={at === 0} onClick={() => onChange(shifted(sections, def.id, -1))} />
                  <IconButton icon="chevron-down" label={`Move ${def.label} down`} size="sm" disabled={at === sections.length - 1} onClick={() => onChange(shifted(sections, def.id, 1))} />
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
