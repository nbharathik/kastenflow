// A database's views as quiet tabs. The chosen one has a menu: rename,
// duplicate, show as another kind, delete. "+" adds a view. Where not all of
// them fit, a button beside them lists all. Tabs are dragged into order, or
// moved with Alt and an arrow key; a double click or F2 renames.

import "./bar/bar.css";

import { useLayoutEffect, useState, type KeyboardEvent } from "react";

import { scrollAcross } from "../../lib/scroll-column";
import type { TagSchema, TagView, TagViewKind } from "../../lib/vault/types";
import { Menu, openRowMenu, type MenuEntry } from "../../shell/Menu";
import { useScrollEdges } from "../../shell/scroll-edges";
import { Icon } from "../../ui/Icon";
import type { IconName } from "../../ui/icons";
import { useWorkspace } from "../workspace/store";
import { asKind } from "./bar/kinds";
import { useReorder } from "./bar/use-reorder";
import { KIND_NAMES, VIEW_KINDS, freshName, newView } from "./model";
import { altMove, moveSort } from "./sort-order";
import { useTags } from "./store";
import type { Told } from "./view-undo";

export const KIND_ICONS: Record<TagViewKind, IconName> = { table: "table", kanban: "kanban", list: "list", calendar: "calendar", gallery: "gallery", timeline: "calendar-days", chart: "chart" };

const small = (name: IconName) => <Icon name={name} className="size-4" />;

interface ViewTabsProps {
  views: TagView[];
  active: number;
  schema: TagSchema | null;
  onSelect(index: number): void;
  /** Saves the views, then shows `selected` when given. */
  onSave(next: TagView[], selected: string | undefined, told: Told): void;
}

export function ViewTabs({ views, active, schema, onSelect, onSave }: ViewTabsProps) {
  const [renaming, setRenaming] = useState<number | null>(null);
  const undated = !(schema?.properties ?? []).some((p) => p.type === "date");
  const reorder = (from: number, to: number) => onSave([...moveSort(views, from, to)], views[active]!.name, { text: `Moved the view “${views[from]!.name}”` });
  const { list, onPointerDown } = useReorder<HTMLDivElement>("x", reorder);
  const more = useScrollEdges(list, views);

  // The chosen tab is in sight, also when there are more than fit. Only the row moves:
  // scrollIntoView would take the page along to a database further down on it.
  const chosen = views[active]?.name;
  const clipped = more.start || more.end;
  useLayoutEffect(() => {
    const row = list.current;
    const tab = row?.querySelector('[aria-selected="true"]')?.parentElement;
    if (!row || !tab) return;
    scrollAcross(tab, row);
    // Past the first and the last is only the row's own edge, which is no view out of sight.
    if (!tab.nextElementSibling) row.scrollLeft = row.scrollWidth;
    else if (!tab.previousElementSibling) row.scrollLeft = 0;
  }, [chosen, clipped, list]);

  /** Runs `make` with a schema that has a date: a timeline places pages by one, so a database without gets one first. */
  const dated = async (kind: TagViewKind, make: (schema: TagSchema | null) => void) => {
    if (kind !== "timeline" || !undated) return make(schema);
    if (!schema) return useWorkspace.getState().toast("A timeline needs a date property. Add one with Properties first.");
    const keys = new Set(schema.properties.map((p) => p.key.toLowerCase()));
    let key = "date";
    for (let n = 2; keys.has(key); n++) key = `date_${n}`;
    const properties = [...schema.properties, { key, type: "date", options: [] }];
    if (await useTags.getState().saveProperties(schema.name, properties)) make({ ...schema, properties });
  };
  const add = (kind: TagViewKind) =>
    void dated(kind, (now) => {
      const view = newView(kind, now, views);
      onSave([...views, view], view.name, { text: `Added the view “${view.name}”`, back: () => onSelect(active) });
    });
  const turn = (i: number, kind: TagViewKind) =>
    void dated(kind, (now) => {
      const next = asKind(views[i]!, kind, now, views);
      onSave(views.map((v, j) => (j === i ? next : v)), next.name, { text: `Changed the view “${views[i]!.name}”`, back: () => onSelect(i) });
    });
  // It goes at once; its notice brings it back as it was, and in front again.
  const remove = (i: number) => onSave(views.filter((_, j) => j !== i), views[i === 0 ? 1 : i - 1]!.name, { text: `Deleted the view “${views[i]!.name}”`, notice: true, back: () => onSelect(i) });
  const kinds = (pick: (kind: TagViewKind) => void, now?: TagViewKind): MenuEntry[] =>
    VIEW_KINDS.map((kind) => ({
      label: KIND_NAMES[kind],
      icon: small(KIND_ICONS[kind]),
      hint: kind === now ? "now" : kind === "timeline" && undated ? "adds a date" : undefined,
      disabled: kind === now,
      onSelect: () => pick(kind),
    }));
  const menu = (view: TagView, i: number): MenuEntry[] => [
    { label: "Rename", icon: small("edit"), hint: "F2", onSelect: () => setRenaming(i) },
    {
      label: "Duplicate",
      icon: small("copy"),
      onSelect: () => {
        const copy = { ...view, name: freshName(views, view.name) };
        onSave([...views.slice(0, i + 1), copy, ...views.slice(i + 1)], copy.name, { text: `Duplicated the view “${view.name}”`, back: () => onSelect(i) });
      },
    },
    { label: "Show as", icon: small(KIND_ICONS[view.type]), submenu: kinds((kind) => turn(i, kind), view.type) },
    ...(views.length > 1 ? (["divider", { label: "Delete view", icon: small("trash"), danger: true, onSelect: () => remove(i) }] as const) : []),
  ];

  const onKeyDown = (event: KeyboardEvent<HTMLElement>, i: number) => {
    const focus = (at: number) => list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[at]?.focus();
    if (event.altKey) {
      const to = altMove(event.key, i);
      if (to === null || to < 0 || to >= views.length) return;
      event.preventDefault();
      reorder(i, to);
      requestAnimationFrame(() => focus(to));
      return;
    }
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    const last = views.length - 1;
    const to = event.key === "ArrowRight" ? (i === last ? 0 : i + 1) : event.key === "ArrowLeft" ? (i === 0 ? last : i - 1) : event.key === "Home" ? 0 : event.key === "End" ? last : null;
    if (to !== null) {
      event.preventDefault();
      onSelect(to);
      focus(to);
    } else if (event.key === "F2") {
      event.preventDefault();
      setRenaming(i);
    }
  };

  return (
    <div className="kasten-bar-tabs">
      <div ref={list} role="tablist" aria-label="Views" className={`kasten-bar-tablist${more.start ? " is-clipped-start" : ""}${more.end ? " is-clipped-end" : ""}`} onPointerDown={onPointerDown}>
        {views.map((view, i) =>
          renaming === i ? (
            <RenameField
              key={view.name}
              name={view.name}
              taken={views.filter((_, j) => j !== i).map((v) => v.name.toLowerCase())}
              onDone={(name, byKey) => {
                setRenaming(null);
                // The keys go on from the tab, not from the top of the window.
                if (byKey) requestAnimationFrame(() => list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[i]?.focus());
                if (name && name !== view.name) onSave(views.map((v, j) => (j === i ? { ...v, name } : v)), name, { text: `Renamed the view “${view.name}” to “${name}”`, back: () => onSelect(i) });
              }}
            />
          ) : (
            <span key={view.name} role="presentation" data-reorder="" className={`kasten-bar-tab${i === active ? " is-active" : ""}`} onContextMenu={openRowMenu}>
              <button type="button" role="tab" aria-selected={i === active} tabIndex={i === active ? 0 : -1} title={view.name} onClick={() => onSelect(i)} onDoubleClick={() => setRenaming(i)} onKeyDown={(event) => onKeyDown(event, i)}>
                <Icon name={KIND_ICONS[view.type]} className="size-[15px]" />
                <span className="truncate">{view.name}</span>
              </button>
              {i === active && (
                <Menu label={`Options for the view ${view.name}`} align="left" buttonClass="kasten-bar-tab-more kasten-bar-tool" items={menu(view, i)}>
                  <Icon name="more" className="size-4" />
                </Menu>
              )}
            </span>
          ),
        )}
      </div>
      {clipped && (
        <Menu label="All views" align="left" buttonClass="ui-icon-btn is-sm kasten-bar-tool" items={views.map((view, i) => ({ id: view.name, label: view.name, icon: small(KIND_ICONS[view.type]), checked: i === active, onSelect: () => onSelect(i) }))}>
          <Icon name="chevron-down" className="size-[15px]" />
        </Menu>
      )}
      <Menu label="Add a view" align="left" buttonClass="ui-icon-btn is-sm kasten-bar-tool" items={kinds(add)}>
        <Icon name="plus" className="size-[15px]" />
      </Menu>
    </div>
  );
}

function RenameField({ name, taken, onDone }: { name: string; taken: string[]; onDone: (name: string | null, byKey: boolean) => void }) {
  const [value, setValue] = useState(name);
  const clash = taken.includes(value.trim().toLowerCase());
  const finish = (byKey: boolean) => onDone(value.trim() && !clash ? value.trim() : null, byKey);
  return (
    <input
      autoFocus
      aria-label="View name"
      aria-invalid={clash}
      title={clash ? "Another view has this name" : undefined}
      className="kasten-bar-rename"
      value={value}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(false)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") finish(true);
        if (e.key === "Escape") {
          e.stopPropagation();
          onDone(null, true);
        }
      }}
    />
  );
}
