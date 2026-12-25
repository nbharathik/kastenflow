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
import { moved, sameList, shifted, toggled, type SectionDef } from "./sections";

interface CustomizeProps<Id extends string> {
  /** What is customized, e.g. "Project home". */
  label: string;
  defs: readonly SectionDef<Id>[];
  sections: readonly Id[];
  defaults: readonly Id[];
  /** A choice that is saved in a file answers when it is; the list shows it at once. */
  onChange(next: Id[]): void | Promise<unknown>;
  extra?: ReactNode;
  /** Where there are two columns: the one each section stands in, and how to put it in the other. */
  columns?: { of(id: Id): "main" | "side"; put(id: Id, column: "main" | "side"): void; moved: boolean; reset(): void };
  /** The words of the button that puts the usual set back. */
  resetLabel?: string;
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

export function Customize<Id extends string>({ label, defs, sections: saved, defaults, onChange: save, extra, columns, resetLabel = "Reset to the usual" }: CustomizeProps<Id>) {
  const [sections, onChange] = useAhead(saved, save);
  const [open, setOpen] = useState(false);
  /** At either end its arrow goes quiet, so the keyboard goes on from the other one. */
  const step = (event: MouseEvent<HTMLElement>, id: Id, by: -1 | 1) => {
    const pressed = event.currentTarget;
    const other = by < 0 ? pressed.nextElementSibling : pressed.previousElementSibling;
    onChange(shifted(sections, id, by));
    requestAnimationFrame(() => {
      const now = document.activeElement;
      if (now === document.body || now?.matches(":disabled")) (other as HTMLElement | null)?.focus();
    });
  };
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  // While one is dragged only this list shows the new order.
  const { order, held, press } = useReorder(list, sections, (id, to) => onChange(moved(sections, id as Id, to as Id)));
  useFlip(list, order.join(" "));
  // Shown sections first, in their order, then the rest as defs has them.
  const rows = [...order.map((id) => defs.find((d) => d.id === id)!).filter(Boolean), ...defs.filter((d) => !sections.includes(d.id))];
  return (
    <span className="relative inline-flex">
      <IconButton ref={button} icon="sliders" label={`Customize ${label.toLowerCase()}`} size="sm" active={open} onClick={() => setOpen((o) => !o)} />
      {open && (
        <Popup label={`Customize ${label.toLowerCase()}`} anchor={button} onClose={() => setOpen(false)} className="kasten-dash-customize">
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
                      <IconButton icon="chevron-up" label={`Move ${def.label} up`} size="sm" disabled={at === 0} onClick={(event) => step(event, def.id, -1)} />
                      <IconButton icon="chevron-down" label={`Move ${def.label} down`} size="sm" disabled={at === sections.length - 1} onClick={(event) => step(event, def.id, 1)} />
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
