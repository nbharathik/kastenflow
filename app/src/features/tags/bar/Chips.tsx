// What is on in a view, as a row of small chips under the bar: its sorts,
// filters and group. A chip opens what it was set with, x takes it off. With
// nothing on there is no row.

import { useRef, useState, type RefObject } from "react";

import { droppedAt } from "../../../lib/drop";
import { useFlip } from "../../../lib/flip";
import type { TagView, ViewFilter } from "../../../lib/vault/types";
import { Menu, type MenuEntry } from "../../../shell/Menu";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Segmented } from "../../../ui/Segmented";
import { Dropdown } from "../../library/Dropdown";
import { keyLabel } from "../model";
import { altMove, moveSort } from "../sort-order";
import { describe, fieldOf, type Field } from "../filter/conditions";
import { useWorkspace } from "../../workspace/store";
import { FilterPanel } from "./FilterPanel";
import { Panel } from "./Panel";

type Sort = NonNullable<TagView["sort"]>[number];

interface Props {
  view: TagView;
  fields: readonly Field[];
  /** For each filter, why it lets nothing through. */
  problems: readonly (string | null)[];
  /** What the view is grouped by, where grouping can be taken away. */
  group: { label: string; items: MenuEntry[]; onRemove(): void } | null;
  /** Whether the view puts its pages in an order at all. */
  sorted: boolean;
  /** What "+" offers. */
  more: MenuEntry[];
  plus: RefObject<HTMLSpanElement | null>;
  /** "12 of 40", when not all are shown. */
  count: string | null;
  onChange(next: TagView): void;
  onClear(): void;
}

export function Chips({ view, fields, problems, group, sorted, more, plus, count, onChange, onClear }: Props) {
  const notes = useWorkspace((s) => s.notes);
  const filters = view.filter ?? [];
  const sorts = sorted ? (view.sort ?? []) : [];
  const set = (patch: Partial<TagView>) => onChange({ ...view, ...patch });
  const any = view.filter_mode === "any";
  // The sort chip being dragged to a new place in the order.
  const [dragging, setDragging] = useState<number | null>(null);
  // One put elsewhere slides there, and the others make room.
  /** How far into the chip the pointer holds it. */
  const grab = useRef(0);
  const chips = useRef<HTMLDivElement>(null);
  useFlip(chips, sorts.map((sort) => sort.key).join("\n"));

  return (
    <div ref={chips} className="kasten-bar-chips">
      {sorts.map((sort, i) => (
        <span
          // By place: its panel stays open while its property is changed in it.
          key={`s${i}`}
          className={`kasten-bar-chip${dragging === i ? " is-dragging" : ""}`}
          data-flip={`sort:${sort.key}`}
          draggable={sorts.length > 1}
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", keyLabel(view, sort.key));
            grab.current = e.clientX - e.currentTarget.getBoundingClientRect().left;
            setDragging(i);
          }}
          onDragOver={(e) => dragging !== null && e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (dragging !== null) droppedAt(`sort:${sorts[dragging]!.key}`, { x: e.clientX - grab.current });
            if (dragging !== null) set({ sort: [...moveSort(sorts, dragging, i)] });
            setDragging(null);
          }}
          onDragEnd={() => setDragging(null)}
        >
          <SortChip view={view} sorts={sorts} at={i} fields={fields} onSorts={(next) => set({ sort: next })} />
        </span>
      ))}
      {filters.map((filter, i) => (
        <span key={`f${i}`} className={`kasten-bar-chip${problems[i] ? " is-off" : ""}`}>
          <FilterChip
            text={describe(fieldOf(fields, view, filter.key), filter, notes)}
            filter={filter}
            problem={problems[i] ?? null}
            // One the database does not describe is still there to be changed.
            fields={fields.some((f) => f.key === filter.key) ? fields : [fieldOf(fields, view, filter.key), ...fields]}
            onFilter={(next) => set({ filter: filters.map((f, j) => (j === i ? next : f)) })}
            onRemove={() => set({ filter: filters.filter((_, j) => j !== i) })}
          />
        </span>
      ))}
      {filters.length > 1 && (
        <button
          type="button"
          className="kasten-bar-quiet kasten-bar-tool"
          aria-label={any ? "Notes match any filter; change to all" : "Notes match all filters; change to any"}
          title={any ? "A page that passes one of the filters shows. Press for all of them" : "Only pages that pass every filter show. Press for any of them"}
          onClick={() => set({ filter_mode: any ? "all" : "any" })}
        >
          {any ? "Match any" : "Match all"}
        </button>
      )}
      {group && (
        <span className="kasten-bar-chip">
          <Menu label={`Grouped by ${group.label}`} align="left" buttonClass="kasten-bar-chip-main kasten-bar-tool" items={group.items}>
            <Icon name="group" className="size-3.5" />
            <span className="truncate">{group.label}</span>
          </Menu>
          <TakeOff label={`Remove the grouping by ${group.label}`} onPress={group.onRemove} />
        </span>
      )}
      {more.length > 0 && (
        <span ref={plus} className="inline-flex">
          <Menu label="Add a filter or sort" align="left" buttonClass="ui-icon-btn is-sm kasten-bar-tool" items={more}>
            <Icon name="plus" className="size-3.5" />
          </Menu>
        </span>
      )}
      <button type="button" className="kasten-bar-quiet kasten-bar-tool" title="Take off everything in this row" onClick={onClear}>
        Clear
      </button>
      {count && <span className="kasten-bar-count">{count}</span>}
    </div>
  );
}

function TakeOff({ label, onPress }: { label: string; onPress(): void }) {
  return (
    <button type="button" className="kasten-bar-chip-x kasten-bar-tool" aria-label={label} title={label} onClick={onPress}>
      <Icon name="close" className="size-3" />
    </button>
  );
}

interface FilterChipProps {
  text: string;
  filter: ViewFilter;
  problem: string | null;
  fields: readonly Field[];
  onFilter(next: ViewFilter): void;
  onRemove(): void;
}

function FilterChip({ text, filter, problem, fields, onFilter, onRemove }: FilterChipProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={button} type="button" className="kasten-bar-chip-main kasten-bar-tool" title={problem ?? text} data-tip={problem ? "" : undefined} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={problem ? "alert" : "filter"} className="size-3.5" />
        <span className="truncate">{text}</span>
        {problem && <span className="sr-only">. {problem}</span>}
      </button>
      <TakeOff label={`Remove the filter ${text}`} onPress={onRemove} />
      {open && <FilterPanel anchor={button} fields={fields} filter={filter} problem={problem} onFilter={onFilter} onRemove={onRemove} onClose={() => setOpen(false)} />}
    </>
  );
}

const WAYS = [
  { value: "asc", label: "Ascending" },
  { value: "desc", label: "Descending" },
] as const;

interface SortChipProps {
  view: TagView;
  sorts: readonly Sort[];
  at: number;
  fields: readonly Field[];
  onSorts(next: Sort[]): void;
}

function SortChip({ view, sorts, at, fields, onSorts }: SortChipProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const sort = sorts[at]!;
  const name = keyLabel(view, sort.key);
  const several = sorts.length > 1;
  const put = (patch: Partial<Sort>) => onSorts(sorts.map((s, i) => (i === at ? { ...s, ...patch } : s)));
  const remove = () => onSorts(sorts.filter((_, i) => i !== at));
  // Its own key, and those no other sort uses.
  const keys = fields.filter((f) => f.key === sort.key || !sorts.some((s) => s.key === f.key));
  return (
    <>
      <button
        ref={button}
        type="button"
        className="kasten-bar-chip-main kasten-bar-tool"
        aria-label={`Sort by ${name}, ${sort.dir === "asc" ? "ascending" : "descending"}${several ? `, ${at + 1} of ${sorts.length}` : ""}`}
        title={several ? "Drag, or Alt with an arrow key, to change which sort comes first" : `Sorted by ${name}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          const to = e.altKey ? altMove(e.key, at) : null;
          if (to === null || to < 0 || to >= sorts.length) return;
          e.preventDefault();
          onSorts([...moveSort(sorts, at, to)]);
          // The keys go on with the sort that was moved.
          button.current?.closest(".kasten-bar-chips")?.querySelectorAll<HTMLElement>("[data-sort]")[to]?.focus();
        }}
        data-sort=""
      >
        <Icon name="sort" className="size-3.5" />
        {several && <span className="text-muted">{at + 1}</span>}
        <span className="truncate">{name}</span>
        <span aria-hidden="true">{sort.dir === "asc" ? "↑" : "↓"}</span>
      </button>
      <TakeOff label={`Remove the sort by ${name}`} onPress={remove} />
      {open && (
        <Panel label="Change the sort" anchor={button} onClose={() => setOpen(false)} className="is-form">
          <Dropdown label="Property" value={sort.key} display={name} options={keys.map((f) => ({ value: f.key, label: f.label }))} onChange={(key) => put({ key })} />
          <Segmented label="Order" radio value={sort.dir} choices={WAYS} onChange={(dir) => put({ dir })} />
          <Button
            tone="quiet"
            icon="trash"
            className="kasten-bar-panel-foot"
            onClick={() => {
              setOpen(false);
              remove();
            }}
          >
            Remove sort
          </Button>
        </Panel>
      )}
    </>
  );
}
