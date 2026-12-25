// What a view shows and in which order: its filters and sorts as chips, a
// board's "group by" and a calendar's date. Every change is saved with the
// view in the tag's YAML.

import { useRef, useState } from "react";

import type { NoteMeta, TagSchema, TagView } from "../../lib/vault/types";
import { Dropdown } from "../library/Dropdown";
import { fieldsOf, type Field } from "./filter/conditions";
import { AddFilter, FilterChips, useFilterProblems } from "./filter/Filters";
import { useFrontActions } from "./in-front";
import { keyLabel } from "./model";
import { altMove, moveSort } from "./sort-order";
import type { SubItems } from "./sub-items";
import { SubItemsMenu } from "./SubItemsMenu";
import { TableOptions } from "./TableOptions";
import { collapseAll, expandAll } from "./views/table/open-rows";
import { groupChoices } from "./views/table/group";
import { TimelineSettings } from "./views/timeline/TimelineSettings";

interface ViewBarProps {
  view: TagView;
  schema: TagSchema | null;
  shown: number;
  total: number;
  /** The notes the filters choose among, so one that can never match says why. */
  rows?: readonly NoteMeta[];
  onChange(next: TagView): void;
  /** A quick find over the view's notes, kept out of the saved view. */
  find?: { query: string; onQuery(query: string): void };
  /** The "Sub-items" menu's data (useSubItems); without it the bar has no such menu. */
  subItems?: { menu: SubItems["menu"]; present: boolean };
}

export function ViewBar({ view, schema, shown, total, rows, onChange, find, subItems }: ViewBarProps) {
  const fields = fieldsOf(schema, view);
  const problems = useFilterProblems(view, schema, rows);
  // Nothing is shown and one filter alone sees to that: it is said where the rows would be.
  const never = shown === 0 ? (problems.find(Boolean) ?? null) : null;
  const sorts = view.sort ?? [];
  const selects = (schema?.properties ?? []).filter((p) => p.type === "select");
  const dates = (schema?.properties ?? []).filter((p) => p.type === "date");
  const set = (patch: Partial<TagView>) => onChange({ ...view, ...patch });
  // The sort chip being dragged to a new place in the order.
  const [dragging, setDragging] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const menu = subItems?.menu ?? null;
  const subOn = view.type === "table" && view.sub_items === true && menu !== null;
  // What the palette can do to this view (see commands.ts).
  useFrontActions("bar", root, {
    view,
    schema,
    onChange,
    groups: view.type === "table" ? groupChoices(view, schema) : undefined,
    expandAll: subOn && menu.parents.length > 0 ? () => expandAll(menu.openKey, menu.parents) : undefined,
    collapseAll: subOn ? () => collapseAll(menu.openKey) : undefined,
  });

  return (
    <div ref={root} className="kasten-tagdb-bar" role="toolbar" aria-label="View settings">
      {view.type === "kanban" && selects.length > 0 && (
        <Dropdown label="Group by" value={view.group_by ?? selects[0]!.key} options={selects.map((p) => ({ value: p.key, label: p.key }))} onChange={(group_by) => set({ group_by })} />
      )}
      {view.type === "calendar" && dates.length > 0 && (
        <Dropdown label="By" value={view.date ?? dates[0]!.key} options={dates.map((p) => ({ value: p.key, label: p.key }))} onChange={(date) => set({ date })} />
      )}
      {view.type === "timeline" && <TimelineSettings view={view} schema={schema} onChange={onChange} />}
      {subItems && <SubItemsMenu view={view} menu={subItems.menu} present={subItems.present} onChange={onChange} />}
      <TableOptions view={view} schema={schema} onChange={onChange} />
      <FilterChips view={view} schema={schema} problems={problems} onChange={set} />
      {view.type !== "calendar" && view.type !== "timeline" &&
        sorts.map((s, i) => (
          <span
            key={`s:${s.key}:${sorts.slice(0, i).filter((x) => x.key === s.key).length}`}
            className={`kasten-tagdb-rule${dragging === i ? " is-dragging" : ""}`}
            draggable={sorts.length > 1}
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", keyLabel(view, s.key));
              setDragging(i);
            }}
            onDragOver={(e) => dragging !== null && e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (dragging !== null) set({ sort: [...moveSort(sorts, dragging, i)] });
              setDragging(null);
            }}
            onDragEnd={() => setDragging(null)}
          >
            <button
              type="button"
              aria-label={`Sort ${keyLabel(view, s.key)} ${s.dir === "asc" ? "descending" : "ascending"}`}
              title={sorts.length > 1 ? `Drag, or Alt with an arrow key, to change the order (${i + 1} of ${sorts.length})` : undefined}
              onClick={() => set({ sort: sorts.map((x, j) => (j === i ? { ...x, dir: x.dir === "asc" ? "desc" : "asc" } : x)) })}
              onKeyDown={(e) => {
                const to = e.altKey ? altMove(e.key, i) : null;
                if (to === null || to < 0 || to >= sorts.length) return;
                e.preventDefault();
                set({ sort: [...moveSort(sorts, i, to)] });
              }}
            >
              {sorts.length > 1 && <span className="text-muted">{i + 1}</span>} {keyLabel(view, s.key)} {s.dir === "asc" ? "↑" : "↓"}
            </button>
            <button type="button" aria-label={`Remove the sort by ${keyLabel(view, s.key)}`} onClick={() => set({ sort: sorts.filter((_, j) => j !== i) })}>
              ×
            </button>
          </span>
        ))}
      <AddFilter view={view} schema={schema} onAdd={(f) => set({ filter: [...(view.filter ?? []), f] })} />
      {view.type !== "calendar" && view.type !== "timeline" && <AddSort keys={fields.filter((k) => !sorts.some((s) => s.key === k.key))} onAdd={(key) => set({ sort: [...sorts, { key, dir: "asc" }] })} />}
      <span className="flex-1" />
      {find && (
        <input
          type="search"
          value={find.query}
          onChange={(e) => find.onQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && find.query && (e.stopPropagation(), find.onQuery(""))}
          placeholder="Find in view…"
          aria-label="Find in this view"
          className="kasten-tagdb-find"
        />
      )}
      {shown !== total && (
        <span className="text-13 text-muted">
          {shown.toLocaleString()} of {total.toLocaleString()}
        </span>
      )}
      {never && (
        <p className="kasten-tagdb-why" role="status">
          {never}
        </p>
      )}
    </div>
  );
}

function AddSort({ keys, onAdd }: { keys: Field[]; onAdd: (key: string) => void }) {
  if (keys.length === 0) return null;
  return (
    <Dropdown label="Sort" value="" display="+ Sort" options={keys.map((k) => ({ value: k.key, label: k.label }))} onChange={(key) => key && onAdd(key)} />
  );
}
