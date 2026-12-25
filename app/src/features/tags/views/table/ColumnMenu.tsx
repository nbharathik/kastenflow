// A column's menu (sort, filter, group, move, hide) and the "+" menu that adds a property or
// shows a hidden one again. Every choice is saved with the view.

import { useContext, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";

import type { TagSchema, TagView } from "../../../../lib/vault/types";
import { FilterPanel } from "../../bar/FilterPanel";
import { fieldsOf } from "../../filter/conditions";
import { hiddenColumns, hideColumn, moveColumn, showColumn, sortColumn, sortOf, type Column } from "./columns";
import { Floating } from "./Floating";
import { own } from "./format";
import { calcOf, defaultCalc, kindOf, withCalc } from "./calc";
import { groupChoices, withGroup } from "./group";
import { Glyph, TitleMark } from "./icons";
import { NewProperty, TYPES } from "./NewProperty";
import { hasOptions } from "./option-edit";
import { OptionsEditor } from "./OptionsEditor";
import { SchemaToolsContext } from "./schema-tools";

const TYPE_NAMES: Record<string, string> = {
  title: "Title",
  text: "Text",
  number: "Number",
  select: "Select",
  multi_select: "Multi-select",
  date: "Date",
  checkbox: "Checkbox",
  url: "URL",
  relation: "Relation",
  formula: "Formula",
};

export const typeName = (column: Column) => (column.kind === "builtin" ? "Note field" : (own(TYPE_NAMES, column.type) ?? column.type));

/** Arrow keys between a menu's items; the first takes focus when it opens. */
export function useMenuKeys(onClose: () => void) {
  const menu = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    menu.current?.querySelector<HTMLElement>('[role^="menuitem"]:not(:disabled)')?.focus({ preventScroll: true });
  }, []);
  const onKeyDown = (e: KeyboardEvent) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      items[(at + step + items.length) % items.length]?.focus();
    } else if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      onClose();
    }
  };
  return { menu, onKeyDown };
}

interface ItemProps {
  icon: string;
  label: string;
  /** The key that does the same. */
  hint?: string;
  disabled?: boolean;
  onSelect(): void;
}

export function Item({ icon, label, hint, disabled, onSelect }: ItemProps) {
  return (
    <button type="button" role="menuitem" className="kasten-table-menu-item" disabled={disabled} onClick={onSelect}>
      <Glyph name={icon} />
      <span>{label}</span>
      {hint && (
        <span aria-hidden="true" className="kasten-table-menu-type">
          {hint}
        </span>
      )}
    </button>
  );
}

interface ColumnMenuProps {
  anchor: RefObject<HTMLElement | null>;
  column: Column;
  /** Its place among the columns, the title being 0. */
  index: number;
  count: number;
  view: TagView;
  schema: TagSchema | null;
  change(next: TagView): void;
  /** `refocus` gives keys back to the header's button. */
  onClose(refocus: boolean): void;
}

export function ColumnMenu({ anchor, column, index, count, view, schema, change, onClose }: ColumnMenuProps) {
  const { menu, onKeyDown } = useMenuKeys(() => onClose(true));
  const act = (next: TagView) => {
    onClose(true);
    if (next !== view) change(next);
  };
  const dir = sortOf(view, column.key);
  const groupable = view.type === "table" && groupChoices(view, schema).some((c) => c.key === column.key);
  const grouped = view.group_by === column.key;
  const fields = fieldsOf(schema, view);
  const [filtering, setFiltering] = useState(false);
  const [editingOptions, setEditingOptions] = useState(false);
  if (editingOptions && schema) return <OptionsEditor anchor={anchor} column={column} schema={schema} onClose={onClose} />;
  if (filtering) {
    return <FilterPanel anchor={anchor} align="left" fields={fields} about={column.key} onFilter={(filter) => change({ ...view, filter: [...(view.filter ?? []), filter] })} onClose={() => onClose(true)} />;
  }
  return (
    <Floating anchor={anchor} role="menu" label={`${column.label} column`} onClose={() => onClose(false)} minWidth={210}>
      <div ref={menu} className="kasten-table-menu" onKeyDown={onKeyDown}>
        <div className="kasten-table-menu-head">
          {column.kind === "title" ? <TitleMark /> : <Glyph name={column.type} />}
          <span className="truncate">{column.label}</span>
          <span className="kasten-table-menu-type">{typeName(column)}</span>
        </div>
        <Item icon="up" label={dir === "asc" ? "Sorted ascending" : "Sort ascending"} disabled={dir === "asc" && view.sort?.length === 1} onSelect={() => act(sortColumn(view, column.key, "asc"))} />
        <Item icon="down" label={dir === "desc" ? "Sorted descending" : "Sort descending"} disabled={dir === "desc" && view.sort?.length === 1} onSelect={() => act(sortColumn(view, column.key, "desc"))} />
        {fields.some((f) => f.key === column.key) && <Item icon="filter" label="Filter by this column" onSelect={() => setFiltering(true)} />}
        {!calcOf(view, column) && <Item icon="number" label="Calculate" onSelect={() => act(withCalc(view, column.key, defaultCalc(kindOf(column))))} />}
        {groupable && <Item icon="select" label={grouped ? "Remove grouping" : "Group by this column"} onSelect={() => act(withGroup(view, grouped ? null : column.key))} />}
        {schema && column.kind === "prop" && hasOptions(column.type) && <Item icon="select" label="Options" onSelect={() => setEditingOptions(true)} />}
        {column.kind !== "title" && (
          <>
            <hr className="kasten-table-menu-line" />
            <Item icon="left" label="Move left" hint="Alt+←" disabled={index <= 1} onSelect={() => act(moveColumn(view, schema, column.key, -1))} />
            <Item icon="right" label="Move right" hint="Alt+→" disabled={index >= count - 1} onSelect={() => act(moveColumn(view, schema, column.key, 1))} />
            <Item icon="hide" label="Hide in this view" onSelect={() => act(hideColumn(view, schema, column.key))} />
          </>
        )}
      </div>
    </Floating>
  );
}

interface AddColumnProps {
  view: TagView;
  schema: TagSchema | null;
  change(next: TagView): void;
}

/** "+" at the end of the header: a new property by its type, and below that the ones this view hides. */
export function AddColumn({ view, schema, change }: AddColumnProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        className="kasten-table-add-col"
        aria-label="Add a property"
        title="Add a property"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Glyph name="plus" />
      </button>
      {open && <AddColumnMenu anchor={button} view={view} schema={schema} change={change} onClose={close} />}
    </>
  );
}

function AddColumnMenu({ anchor, view, schema, change, onClose }: AddColumnProps & { anchor: RefObject<HTMLElement | null>; onClose(refocus: boolean): void }) {
  const { menu, onKeyDown } = useMenuKeys(() => onClose(true));
  const { save } = useContext(SchemaToolsContext);
  const hidden = hiddenColumns(view, schema);
  const [making, setMaking] = useState<string | null>(null);
  if (making && save) return <NewProperty anchor={anchor} view={view} schema={schema} type={making} save={save} change={change} onClose={onClose} />;
  const group = (label: string, columns: Column[]) =>
    columns.length > 0 && (
      <>
        <div className="kasten-table-menu-label">{label}</div>
        {columns.map((column) => (
          <Item
            key={column.key}
            icon={column.type}
            label={column.label}
            onSelect={() => {
              onClose(true);
              change(showColumn(view, schema, column.key));
            }}
          />
        ))}
      </>
    );
  return (
    <Floating anchor={anchor} role="menu" label="Add a property" onClose={() => onClose(false)} minWidth={230}>
      <div ref={menu} className="kasten-table-menu" onKeyDown={onKeyDown}>
        {save && (
          <>
            <div className="kasten-table-menu-label">New property</div>
            {TYPES.map(([type, label]) => (
              <Item key={type} icon={type} label={label} onSelect={() => setMaking(type)} />
            ))}
          </>
        )}
        {group(
          "Hidden in this view",
          hidden.filter((c) => c.kind === "prop"),
        )}
        {group(
          "Every page has",
          hidden.filter((c) => c.kind === "builtin"),
        )}
      </div>
    </Floating>
  );
}
