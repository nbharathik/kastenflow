// What a list and a gallery of pages have in common: their rows and groups,
// the keys, picking, a row's menu, new pages typed in place, and pages dragged
// into another group or into an order of their own.

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";

import type { NoteMeta } from "../../../../lib/vault/types";
import { useListKeys, type ListKeys, type ListLayout } from "../../../../ui/useListKeys";
import { relatedNote } from "../../../panel/links/related";
import { useListPeek } from "../../../peek/order";
import { usePageActions, type PageActions } from "../../../pick/use-page-actions";
import { titleOf } from "../../../workspace/names";
import { usePlaceState } from "../../../workspace/place-state";
import { howFromView, useWorkspace } from "../../../workspace/store";
import { openBeside } from "../beside";
import { countOf, firstOf, useEntries, useStay, type Count, type Entries } from "../entries";
import { shownDefs, type ShownDef } from "../shown";
import type { GroupSpec } from "../table/group";
import type { ViewProps } from "../types";
import { ALL, groupsOf, listSpec, valuesIn, type PageGroup } from "./groups";
import { PageRowMenu, type RowMenuAt } from "./PageRowMenu";
import { useArrange } from "./use-arrange";
import { useTyping, withFreshLast, type Typing } from "./use-typing";

/** What a row's own buttons ask of the list: one object for all rows, so they stay memoised. */
export interface RowApi {
  beside(path: string): void;
  menu(path: string, at: { x: number; y: number }): void;
}

/** A group with the pages shown of it, and how many it has. */
export interface ShownGroup extends PageGroup {
  total: number;
}

export interface PageList {
  keys: ListKeys;
  label: string;
  /** The pages shown: the first ones, where the view says how many. */
  notes: readonly NoteMeta[];
  paths: readonly string[];
  entries: Entries;
  count: Count;
  byPath: ReadonlyMap<string, NoteMeta>;
  defs: readonly ShownDef[];
  /** The groups, or null when the view has none. */
  groups: readonly ShownGroup[] | null;
  spec: GroupSpec | null;
  /** Whether a page can be made in a group: not in one by the month a page was made, say. */
  canMakeIn: boolean;
  /** Nothing to show, and nothing being typed. */
  empty: boolean;
  /** Whether "New" stands once at the end, rather than in each group. */
  plain: boolean;
  /** Opens a group's field for a new page, unfolding it. */
  newIn(head: string): void;
  typing: Typing;
  asked: PageActions;
  api: RowApi;
  root: RefObject<HTMLDivElement | null>;
  /** For RowList: dragging, and moving a row with Alt and an arrow. */
  handlers: ListHandlers;
  /** The row's menu, while it is open. */
  menu: ReactNode;
}

export interface ListHandlers {
  onDragStart(event: DragEvent<HTMLElement>): void;
  onDragEnter(event: DragEvent<HTMLElement>): void;
  onDragOver(event: DragEvent<HTMLElement>): void;
  onDragLeave(event: DragEvent<HTMLElement>): void;
  onDrop(event: DragEvent<HTMLElement>): void;
  onDragEnd(): void;
  onKeyDown(event: KeyboardEvent<HTMLElement>): void;
}

const NO_FOLDS: readonly string[] = [];

export function usePageList(props: ViewProps, layout: ListLayout = "list", columns = 1): PageList {
  const { tag, schema, view, notes: given, label, takeOut, bare, inPage = false } = props;
  const root = useRef<HTMLDivElement>(null);
  const spec = useMemo(() => listSpec(view, schema), [view, schema]);
  const canMakeIn = spec !== null && valuesIn(spec, null, schema) !== null;
  const typing = useTyping(
    props,
    useCallback(
      (head: string) => {
        const id = head.startsWith("group:") ? head.slice("group:".length) : null;
        return (head !== ALL && spec && valuesIn(spec, id, schema)) || {};
      },
      [spec, schema],
    ),
  );
  const all = useMemo(() => withFreshLast(given, typing.fresh), [given, typing.fresh]);
  const byPath = useMemo(() => new Map(all.map((n) => [n.path, n])), [all]);
  const defs = useMemo(() => shownDefs(view, schema), [view, schema]);

  // Relations are ids; the header says the page's title.
  const vault = useWorkspace((s) => (spec?.kind === "relation" ? s.notes : null));
  const whole = useMemo(() => {
    if (!spec) return null;
    return groupsOf(all, spec, vault ? (id) => { const found = relatedNote(vault, id); return found ? titleOf(found) : id; } : undefined);
  }, [all, spec, vault]);
  // The first pages, in each group: everything from here on is about those shown.
  const entries = useEntries(tag, view, inPage);
  const { most, kept } = entries;
  const groups = useMemo(() => whole && whole.map((g): ShownGroup => ({ ...g, paths: firstOf(g.paths, { most, kept }, (path) => path), total: g.paths.length })), [whole, most, kept]);
  const notes = useMemo(() => (groups ? groups.flatMap((g) => g.paths.map((path) => byPath.get(path)!)) : firstOf(all, { most, kept }, (n) => n.path)), [groups, all, byPath, most, kept]);
  useStay(entries, all, notes);
  // Remembered with the place, under the view's name: a page can show several.
  const [folded, setFolded] = usePlaceState<readonly string[]>(`folds ${tag.toLowerCase()} ${view.name} ${view.group_by ?? ""}`, NO_FOLDS);
  const paths = useMemo(() => notes.map((n) => n.path), [notes]);
  const count = groups ? countOf(groups.flatMap((g) => (folded.includes(g.head) ? [] : [{ total: g.total, left: g.total - g.paths.length }]))) : { total: all.length, left: all.length - notes.length };
  const rows = useMemo(() => (groups ? groups.map((g) => ({ id: g.head, items: g.paths, folded: folded.includes(g.head) })) : paths), [groups, paths, folded]);
  const fold = useCallback((head: string, shut: boolean) => setFolded((was) => (shut ? [...was.filter((h) => h !== head), head] : was.filter((h) => h !== head))), [setFolded]);

  const { open: openField } = typing;
  const newIn = useCallback(
    (head: string) => {
      if (head !== ALL) fold(head, false);
      openField(head);
    },
    [fold, openField],
  );
  const onNew = (near: string | null) => {
    if (!groups || !canMakeIn) return newIn(ALL);
    const group = groups.find((g) => g.head === near || g.paths.includes(near ?? "")) ?? groups.find((g) => !folded.includes(g.head)) ?? groups[0];
    newIn(group?.head ?? ALL);
  };

  const [menuAt, setMenuAt] = useState<RowMenuAt | null>(null);
  const asked = usePageActions({ properties: schema?.properties });
  // In the order the rows are drawn in; the pages of a folded group are passed over.
  const beside = useListPeek(useMemo(() => (groups ? groups.filter((g) => !folded.includes(g.head)).flatMap((g) => g.paths) : paths), [groups, paths, folded]));
  // The one list its view is about hears its keys before it was clicked. One that stands in a page with others waits for a click.
  const [main, setMain] = useState(false);
  useLayoutEffect(() => {
    setMain(!bare && root.current !== null && !root.current.closest(".kasten-page-editor"));
  }, [bare]);
  const keys = useListKeys({
    rows,
    layout,
    columns,
    main,
    pickable: true,
    onOpen: (path, event) => useWorkspace.getState().openPath(path, howFromView(event)),
    ...beside,
    onNew,
    onFold: groups ? fold : undefined,
    actions: asked.actions,
    onMenu: (path, at) => api.menu(path, at),
    textOf: (path) => {
      const note = byPath.get(path);
      return note ? titleOf(note) : "";
    },
  });
  const api = useMemo<RowApi>(
    () => ({
      beside(path) {
        keys.goTo(path);
        openBeside(path);
      },
      menu(path, at) {
        // A picked row's menu is for all that are picked.
        const { picked } = keys.state;
        setMenuAt({ paths: picked.has(path) ? keys.subjects() : [path], ...at });
      },
    }),
    [keys],
  );
  const handlers = useArrange({ props, spec, groups, notes, byPath, keys });
  const typed = (head: string) => typing.at === head || typing.waiting.some((line) => line.head === head);
  const empty = all.length === 0 && typing.at === null && typing.waiting.length === 0;
  // The first page typed into an empty view makes the first group: the field stays where it is.
  const plain = !groups || !canMakeIn || groups.length === 0 || typed(ALL);
  const menu = menuAt && <PageRowMenu at={menuAt} keys={keys} asked={asked} takeOut={takeOut} onClose={() => setMenuAt(null)} />;
  return { keys, label: label ?? `Notes tagged #${tag}`, notes, paths, entries, count, byPath, defs, groups, spec, canMakeIn, empty, plain, newIn, typing, asked, api, root, handlers, menu };
}
