// The one bar over a view: its views as tabs, then Filter, Search,
// Properties, More and New. Under it, only while something is on, what the
// view is sorted, filtered and grouped by, as chips. Every change is saved
// with the view; the search is not.

import "./bar/bar.css";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { freeKey, inFocusedPane, modalOpen } from "../../lib/keys";
import type { PropDef, TagSchema, TagView } from "../../lib/vault/types";
import { Menu, type MenuEntry } from "../../shell/Menu";
import { isShown } from "../../shell/visible-dom";
import { Button, IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { SearchField } from "../../ui/SearchField";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { Chips } from "./bar/Chips";
import { fieldsOf, withoutFilters } from "./bar/fields";
import { FilterPanel } from "./bar/FilterPanel";
import { canSort, freeGroup, freeGroups, groupItems, moreItems, sortItems } from "./bar/more-items";
import { PropertiesPanel, showsProperties } from "./bar/PropertiesPanel";
import { useToolbar } from "./bar/use-toolbar";
import { useFrontActions } from "./in-front";
import type { SubItems } from "./sub-items";
import { groupChoices, withGroup } from "./views/table/group";
import { collapseAll, expandAll } from "./views/table/open-rows";

export { FilteredEmpty } from "./bar/FilteredEmpty";

export interface ViewBarProps {
  view: TagView;
  schema: TagSchema | null;
  shown: number;
  total: number;
  onChange(next: TagView): void;
  /** A quick find over the view's notes, kept out of the saved view. */
  find?: { query: string; onQuery(query: string): void };
  /** The "Sub-items" menu's data (useSubItems); without it the bar has no such menu. */
  subItems?: { menu: SubItems["menu"]; present: boolean };
  /** The views to choose from (ViewTabs), at the bar's left. */
  tabs?: ReactNode;
  /** In a page: a little lower, and its keys are taken only while the focus is in it. */
  inPage?: boolean;
  /** Makes a page; without it there is no "New". */
  onNew?(): void;
  onAddExisting?(): void;
  /** Saves the properties the pages have, for "New property". */
  onSaveProperties?(properties: PropDef[]): Promise<boolean>;
  /** Opens the editor of all properties. */
  onEditProperties?(): void;
}

type Open = "filter" | "add" | "properties" | null;

export function ViewBar({ view, schema, shown, total, onChange, find, subItems, tabs, inPage = false, onNew, onAddExisting, onSaveProperties, onEditProperties }: ViewBarProps) {
  const root = useRef<HTMLDivElement>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const propertiesButton = useRef<HTMLButtonElement>(null);
  const plus = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState<Open>(null);
  const [asked, setAsked] = useState(false);
  const toolbar = useToolbar(root);

  const fields = fieldsOf(schema, view);
  const filters = view.filter ?? [];
  const sorted = canSort(view);
  const sorts = sorted ? (view.sort ?? []) : [];
  const spec = freeGroup(view, schema);
  const free = freeGroups(view, schema);
  const group = spec && {
    label: free.find((c) => c.key === spec.key)?.label ?? spec.key,
    items: groupItems(view, schema, onChange),
    onRemove: () => onChange(withGroup(view, null)),
  };
  const searching = find !== undefined && (asked || find.query !== "");
  const count = shown !== total ? `${shown.toLocaleString()} of ${total.toLocaleString()}` : null;
  const chips = filters.length > 0 || sorts.length > 0 || group !== null;

  const search = () => {
    setAsked(true);
    root.current?.querySelector<HTMLInputElement>(".kasten-bar-search input")?.focus();
  };
  // Only what is not on yet is offered by "+".
  const more: MenuEntry[] = [
    { label: "Filter", icon: <Icon name="filter" className="size-4" />, onSelect: () => setOpen("add") },
    ...(sorted ? [{ label: "Sort by", icon: <Icon name="sort" className="size-4" />, submenu: sortItems(view, fields, onChange) }] : []),
    ...(free.length > 0 && !group ? [{ label: "Group by", icon: <Icon name="group" className="size-4" />, submenu: groupItems(view, schema, onChange) }] : []),
  ];

  const latest = useRef({ view, onChange });
  latest.current = { view, onChange };
  /** Takes off all that is on, and offers it back. */
  const clear = () => {
    const before = view;
    let next = withoutFilters(view);
    if (sorted) delete next.sort;
    if (group) next = withGroup(next, null);
    onChange(next);
    useWorkspace.getState().toast(`Cleared what was set in “${view.name}”`, {
      label: "Undo",
      run: () => {
        const now = latest.current;
        const back: TagView = { ...now.view };
        for (const key of ["filter", "filter_mode", "sort", "group_by"] as const) if (before[key] !== undefined) Object.assign(back, { [key]: before[key] });
        now.onChange(back);
        return true;
      },
    });
  };

  // What the palette can do to this view (see commands.ts).
  const menu = subItems?.menu ?? null;
  const subOn = view.type === "table" && view.sub_items === true && menu !== null;
  const canShow = showsProperties(view) || onSaveProperties !== undefined || onEditProperties !== undefined;
  useFrontActions("bar", root, {
    view,
    schema,
    onChange,
    groups: view.type === "table" ? groupChoices(view, schema) : undefined,
    expandAll: subOn && menu.parents.length > 0 ? () => expandAll(menu.openKey, menu.parents) : undefined,
    collapseAll: subOn ? () => collapseAll(menu.openKey) : undefined,
    filter: () => setOpen("filter"),
    search: find && search,
    properties: canShow ? () => setOpen("properties") : undefined,
  });
  useSlash(root, inPage, find ? search : () => setOpen("filter"));

  return (
    <div ref={root} className={`kasten-bar${inPage ? " is-in-page" : ""}`} role="toolbar" aria-label="View settings" {...toolbar}>
      <div className="kasten-bar-row">
        {tabs}
        <span className="flex-1" />
        <IconButton ref={filterButton} className="kasten-bar-tool" icon="filter" label="Filter" aria-haspopup="dialog" aria-expanded={open === "filter"} onClick={() => setOpen(open === "filter" ? null : "filter")} />
        {find &&
          (searching ? (
            <SearchField
              className="kasten-bar-search"
              value={find.query}
              onChange={find.onQuery}
              placeholder="Search in this view"
              input={{
                role: "searchbox",
                autoFocus: asked,
                // The first Escape empties it (the field's own), the next one closes it.
                onKeyDown: (event) => {
                  if (event.key !== "Escape") return;
                  event.preventDefault();
                  event.stopPropagation();
                  setAsked(false);
                  requestAnimationFrame(() => root.current?.querySelector<HTMLElement>("[data-bar-search]")?.focus());
                },
                onBlur: () => setAsked(false),
              }}
            />
          ) : (
            <IconButton className="kasten-bar-tool" data-bar-search="" icon="search" label="Search in this view" title="Search in this view (/)" onClick={search} />
          ))}
        {!chips && count && <span className="kasten-bar-count">{count}</span>}
        {canShow && (
          <IconButton
            ref={propertiesButton}
            className="kasten-bar-tool"
            icon="sliders"
            label="Properties"
            title="Properties: what the view shows of its pages"
            aria-haspopup="dialog"
            aria-expanded={open === "properties"}
            onClick={() => setOpen(open === "properties" ? null : "properties")}
          />
        )}
        <Menu label="More" buttonClass="ui-icon-btn kasten-bar-tool" items={moreItems({ view, schema, fields, total, sub: subItems, onChange, onAddExisting })}>
          <Icon name="more" className="size-[17px]" />
        </Menu>
        {onNew && (
          <Button tone="primary" icon="plus" className="kasten-bar-new kasten-bar-tool" aria-label="New page" title="New page" onClick={onNew}>
            New
          </Button>
        )}
      </div>
      {chips && <Chips view={view} fields={fields} group={group} sorted={sorted} more={more} plus={plus} count={count} onChange={onChange} onClear={clear} />}
      {(open === "filter" || open === "add") && (
        <FilterPanel
          anchor={open === "add" && plus.current ? plus : filterButton}
          align={open === "add" ? "left" : "right"}
          fields={fields}
          onFilter={(filter) => onChange({ ...view, filter: [...filters, filter] })}
          onClose={() => setOpen(null)}
        />
      )}
      {open === "properties" && <PropertiesPanel anchor={propertiesButton} view={view} schema={schema} onChange={onChange} onSaveProperties={onSaveProperties} onEdit={onEditProperties} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** `/` opens the search of the view in front: in a tab from anywhere in it, in a page only from inside the database. */
function useSlash(root: RefObject<HTMLElement | null>, inPage: boolean, run: () => void): void {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const bar = root.current;
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || !freeKey(event) || !usePrefs.getState().singleKeys || modalOpen() || !bar) return;
      if (inPage ? !bar.parentElement?.contains(document.activeElement) : !inFocusedPane(bar) || !isShown(bar)) return;
      event.preventDefault();
      latest.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [root, inPage]);
}
