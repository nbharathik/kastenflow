// What stands in the bar's "More": the order, the groups and the looks of a
// view, each kind its own, sub-items, and pages to add. Every choice is saved
// with the view.

import type { TagSchema, TagView, TagViewKind } from "../../../lib/vault/types";
import type { MenuEntry } from "../../../shell/Menu";
import { Icon, type IconName } from "../../../ui/Icon";
import { groupDef } from "../model";
import type { SubItems } from "../sub-items";
import { hasLimit } from "../views/entries";
import { limitItems, limitLabel } from "../views/EntriesFoot";
import { cardPreview, cardSize, withCard, type CardPreview, type CardSize } from "../views/shown";
import { boardPreview, colorDef, hidesEmpty, selectsOf, withBoardPreview, withColorBy, withGroupBy, withHideEmpty } from "../views/kanban/settings";
import { showsCalcs, withCalcRow } from "../views/table/calc";
import { densityOf, frozenOf, wrapOf } from "../views/table/display";
import { groupChoices, withGroup } from "../views/table/group";
import { collapseAll, expandAll } from "../views/table/open-rows";
import { listSpec } from "../views/list/groups";
import { dateDefs, keysOf, laneDef } from "../views/timeline/items";
import type { Field } from "../filter/conditions";

type Change = (next: TagView) => void;

const icon = (name: IconName) => <Icon name={name} className="size-4" />;
const choices = <T extends string>(list: readonly (readonly [T, string])[], now: string, pick: (value: T) => void): MenuEntry[] =>
  list.map(([value, label]) => ({ id: value || "none", label, checked: value === now, onSelect: () => pick(value) }));

/** The view with a setting on or off; one at its default is left out of the file. */
function withFlag(view: TagView, key: "wrap" | "freeze_title" | "sub_items" | "hide_sub_items" | "numbers" | "largest_first", on: boolean, usual = false): TagView {
  const next = { ...view };
  if (on === usual) delete next[key];
  else next[key] = on;
  return next;
}

/** Whether the view puts its pages in an order: a calendar and a timeline place them by day, and a chart draws groups. */
export const canSort = (view: TagView): boolean => view.type !== "calendar" && view.type !== "timeline" && view.type !== "chart";

const FREE: readonly TagViewKind[] = ["table", "list", "gallery"];

/** The keys a view can be grouped by, or not at all; none for a board, a calendar and a timeline, whose groups are what they are made of. */
export const freeGroups = (view: TagView, schema: TagSchema | null): { key: string; label: string }[] => (FREE.includes(view.type) ? groupChoices(view, schema) : []);

/** What such a view is grouped by now. */
export const freeGroup = (view: TagView, schema: TagSchema | null) => (FREE.includes(view.type) ? listSpec(view, schema) : null);

/** Every key to sort by: a press adds it, or takes it off again. */
export function sortItems(view: TagView, fields: readonly Field[], onChange: Change): MenuEntry[] {
  const sorts = view.sort ?? [];
  return fields.map((f) => {
    const on = sorts.some((s) => s.key === f.key);
    return { id: f.key, label: f.label, checked: on, onSelect: () => onChange({ ...view, sort: on ? sorts.filter((s) => s.key !== f.key) : [...sorts, { key: f.key, dir: "asc" }] }) };
  });
}

export function groupItems(view: TagView, schema: TagSchema | null, onChange: Change): MenuEntry[] {
  const now = freeGroup(view, schema)?.key ?? "";
  return choices([["", "No grouping"], ...freeGroups(view, schema).map((c) => [c.key, c.label] as const)], now, (key) => onChange(withGroup(view, key || null)));
}

function boardItems(view: TagView, schema: TagSchema | null, onChange: Change): MenuEntry[] {
  const selects = selectsOf(schema).map((p) => [p.key, p.key] as const);
  if (selects.length === 0) return [];
  return [
    { label: "Group by", icon: icon("group"), submenu: choices(selects, groupDef(view, schema)?.key ?? "", (key) => onChange(withGroupBy(view, key))) },
    { label: "Colour by", icon: icon("palette"), submenu: choices([["", "None"], ...selects], colorDef(view, schema)?.key ?? "", (key) => onChange(withColorBy(view, key || null))) },
    { label: "Card preview", icon: icon("image"), submenu: choices(PREVIEWS, boardPreview(view), (preview) => onChange(withBoardPreview(view, preview))) },
    { label: "Hide empty columns", checked: hidesEmpty(view), onSelect: () => onChange(withHideEmpty(view, !hidesEmpty(view))) },
  ];
}

const PREVIEWS: readonly (readonly [CardPreview, string])[] = [["cover", "Cover"], ["text", "First lines"], ["none", "None"]];
const SIZES: readonly (readonly [CardSize, string])[] = [["small", "Small"], ["medium", "Medium"], ["large", "Large"]];

const galleryItems = (view: TagView, onChange: Change): MenuEntry[] => [
  { label: "Card preview", icon: icon("image"), submenu: choices(PREVIEWS, cardPreview(view), (preview) => onChange(withCard(view, { preview }))) },
  { label: "Card size", icon: icon("size"), submenu: choices(SIZES, cardSize(view), (size) => onChange(withCard(view, { size }))) },
];

function calendarItems(view: TagView, schema: TagSchema | null, onChange: Change): MenuEntry[] {
  const dates = (schema?.properties ?? []).filter((p) => p.type === "date").map((p) => [p.key, p.key] as const);
  if (dates.length === 0) return [];
  return [{ label: "Dates from", icon: icon("calendar"), submenu: choices(dates, view.date ?? dates[0]![0], (date) => onChange({ ...view, date })) }];
}

/** The timeline with one setting changed. Its start is always written, so that it stays a view the vault accepts. */
export function withTimeline(view: TagView, schema: TagSchema | null, patch: { start?: string; end?: string; group_by?: string }): TagView {
  const keys = keysOf(view, schema);
  if (!keys) return view;
  const next: TagView = { ...view };
  for (const [key, value] of Object.entries({ start: keys.start, end: keys.end, group_by: laneDef(view, schema)?.key, ...patch })) {
    if (value) next[key] = value;
    else delete next[key];
  }
  // The end must be another property than the start.
  if (next.end === next.start) delete next.end;
  return next;
}

function timelineItems(view: TagView, schema: TagSchema | null, onChange: Change): MenuEntry[] {
  const keys = keysOf(view, schema);
  if (!keys) return [];
  const dates = dateDefs(schema).map((p) => [p.key, p.key] as const);
  const lanes = (schema?.properties ?? []).filter((p) => p.type === "select" || p.type === "multi_select" || p.type === "relation").map((p) => [p.key, p.key] as const);
  const set = (patch: Parameters<typeof withTimeline>[2]) => onChange(withTimeline(view, schema, patch));
  return [
    { label: "Starts at", icon: icon("calendar"), submenu: choices(dates, keys.start, (start) => set({ start })) },
    { label: "Ends at", icon: icon("calendar-check"), submenu: choices([["", "No end (markers)"], ...dates.filter(([key]) => key !== keys.start)], keys.end ?? "", (end) => set({ end })) },
    { label: "Lanes by", icon: icon("group"), submenu: choices([["", "No lanes"], ...lanes], laneDef(view, schema)?.key ?? "", (group_by) => set({ group_by })) },
  ];
}

/** What is drawn and by what stands over the chart itself. */
const chartItems = (view: TagView, onChange: Change): MenuEntry[] => [
  { label: "Show the numbers", checked: view.numbers === true, onSelect: () => onChange(withFlag(view, "numbers", view.numbers !== true)) },
  { label: "Largest first", checked: view.largest_first === true, onSelect: () => onChange(withFlag(view, "largest_first", view.largest_first !== true)) },
  { label: "Hide empty groups", checked: hidesEmpty(view), onSelect: () => onChange(withHideEmpty(view, !hidesEmpty(view))) },
];

function tableItems(view: TagView, onChange: Change): MenuEntry[] {
  const compact = densityOf(view) === "compact";
  const roomy = () => {
    const next = { ...view };
    delete next.density;
    onChange(next);
  };
  return [
    {
      label: "Layout",
      icon: icon("layout"),
      submenu: [
        { label: "Wrap cells", checked: wrapOf(view), onSelect: () => onChange(withFlag(view, "wrap", !wrapOf(view))) },
        { label: "Freeze the title column", checked: frozenOf(view), onSelect: () => onChange(withFlag(view, "freeze_title", !frozenOf(view), true)) },
        { label: "Show calculations", checked: showsCalcs(view), onSelect: () => onChange(withCalcRow(view, !showsCalcs(view))) },
        "divider",
        { heading: "Row height" },
        { label: "Comfortable", checked: !compact, onSelect: roomy },
        { label: "Compact", checked: compact, onSelect: () => onChange({ ...view, density: "compact" }) },
      ],
    },
  ];
}

/** A table shows sub-items as a tree, or not; the others show them as they are, or leave them out. A calendar has neither. */
function subItems(view: TagView, sub: { menu: SubItems["menu"]; present: boolean } | undefined, onChange: Change): MenuEntry[] {
  if (!sub || view.type === "calendar" || view.type === "chart") return [];
  if (view.type !== "table") {
    const hidden = view.hide_sub_items === true;
    return sub.present || hidden ? [{ label: "Hide sub-items", checked: hidden, onSelect: () => onChange(withFlag(view, "hide_sub_items", !hidden)) }] : [];
  }
  const on = view.sub_items === true;
  const { menu } = sub;
  return [
    {
      label: "Sub-items",
      icon: icon("stack"),
      submenu: [
        { label: "Show sub-items", checked: on, onSelect: () => onChange(withFlag(view, "sub_items", !on)) },
        ...(on && menu
          ? [
              "divider" as const,
              ...(menu.parents.length > 0 ? [{ label: "Expand all", onSelect: () => expandAll(menu.openKey, menu.parents) }] : []),
              { label: "Collapse all", onSelect: () => collapseAll(menu.openKey) },
            ]
          : []),
      ],
    },
  ];
}

interface Source {
  view: TagView;
  schema: TagSchema | null;
  fields: readonly Field[];
  total: number;
  sub?: { menu: SubItems["menu"]; present: boolean };
  /** It stands in a page, which has a number of entries of its own. */
  inPage?: boolean;
  onChange: Change;
  onAddExisting?(): void;
  onForms?(): void;
  onRenameTag?(): void;
  /** What else can be done with the view as a whole. */
  own?: readonly MenuEntry[];
}

export function moreItems({ view, schema, fields, total, sub, inPage = false, onChange, onAddExisting, onForms, onRenameTag, own }: Source): MenuEntry[] {
  const kind: MenuEntry[] =
    view.type === "kanban"
      ? boardItems(view, schema, onChange)
      : view.type === "gallery"
        ? galleryItems(view, onChange)
        : view.type === "calendar"
          ? calendarItems(view, schema, onChange)
          : view.type === "timeline"
            ? timelineItems(view, schema, onChange)
            : view.type === "table"
              ? tableItems(view, onChange)
              : view.type === "chart"
                ? chartItems(view, onChange)
                : [];
  return [
    ...(canSort(view) ? [{ label: "Sort by", icon: icon("sort"), submenu: sortItems(view, fields, onChange) }] : []),
    ...(freeGroups(view, schema).length > 0 ? [{ label: "Group by", icon: icon("group"), submenu: groupItems(view, schema, onChange) }] : []),
    ...kind,
    ...subItems(view, sub, onChange),
    ...(hasLimit(view.type) ? [{ label: limitLabel(view), icon: icon("list"), submenu: limitItems(view, inPage, onChange) }] : []),
    ...(onAddExisting || onForms || onRenameTag ? ["divider" as const] : []),
    ...(onAddExisting ? [{ label: "Add existing pages…", icon: icon("list-plus"), onSelect: onAddExisting }] : []),
    ...(onForms ? [{ label: "Forms…", icon: icon("todo"), onSelect: onForms }] : []),
    ...(onRenameTag ? [{ label: "Rename or merge this tag…", icon: icon("edit"), onSelect: onRenameTag }] : []),
    ...(own ? ["divider" as const, ...own] : []),
    { heading: `${total.toLocaleString()} ${total === 1 ? "page" : "pages"}` },
  ];
}
