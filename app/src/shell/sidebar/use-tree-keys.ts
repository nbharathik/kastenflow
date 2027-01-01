// The tree's keys, over the shared ones of every list (ui/useListKeys.ts):
// which rows there are, what → and ← do in a tree, and what each key does to
// a page, a project, a folder.

import { useLayoutEffect, useMemo, useRef, type KeyboardEvent } from "react";

import { howFromPage } from "../../features/workspace/open-how";
import { usePeek } from "../../features/peek/store";
import { useWorkspace } from "../../features/workspace/store";
import { getReady } from "../../features/workspace/page/get-ready";
import { noteAt } from "../../features/workspace/tree";
import { wentTo } from "../../features/workspace/went";
import type { ListGroup } from "../../ui/list-core";
import { useListKeys, type ListKeys } from "../../ui/useListKeys";
import { openView } from "../NavRow";
import { stepSection } from "./head-menu";
import { foldRow, foldSection, newNear, openRow, pathOfRow, startRename, stepRow } from "./open-row";
import type { SideRow, SideSection } from "./rows";
import { SECTION_VIEW } from "./sections";

/** Rows that say something and do nothing. */
const SILENT = new Set(["none", "naming"]);

export interface Tree {
  sections: readonly SideSection[];
  row(id: string): SideRow | undefined;
  section(id: string): SideSection | undefined;
}

/** The rows by id, kept while they are the same. */
export function useTree(sections: readonly SideSection[]): Tree {
  return useMemo(() => {
    const rows = new Map(sections.flatMap((s) => s.rows.map((r) => [r.id, r] as const)));
    return { sections, row: (id) => rows.get(id), section: (id) => sections.find((s) => s.head === id || s.id === rows.get(id)?.section) };
  }, [sections]);
}

interface Acts {
  makes(section: SideSection): void;
  menu(id: string, at: { x: number; y: number }): void;
  /** Acts on the picked pages, or on the current row. */
  move(ids: string[]): void;
  tag(ids: string[]): void;
  trash(ids: string[]): void;
  filter(): void;
  /** ↑ from the first row: what stands above the tree takes the keys. */
  above(): void;
}

/** The row that stands for the open page, or the one it lies in: in its own section rather than among the Favourites or the recent ones. */
function activeRow({ sections }: Tree): SideRow | undefined {
  const rows = sections.filter((s) => !s.folded).flatMap((s) => s.rows.filter((r) => r.active || r.holds));
  return rows.find((r) => r.section !== "Favourites" && r.section !== "Recent") ?? rows[0];
}

export function useTreeKeys(tree: Tree, acts: Acts): { keys: ListKeys; onKeyDown(event: KeyboardEvent): void } {
  const { sections } = tree;
  const rows = useMemo<ListGroup[]>(() => sections.map((s) => ({ id: s.head, folded: s.folded, items: s.rows.filter((r) => !SILENT.has(r.kind)).map((r) => r.id) })), [sections]);
  const peeked = usePeek((s) => (s.peek?.mode === "side" ? s.peek.path : null));
  /** Where a "Show more" stood that the keys were on: the first of the rows it brought takes them. */
  const brought = useRef<{ section: string; at: number } | null>(null);
  const list = useRef<ListKeys | null>(null);
  const peek = useMemo(() => {
    if (peeked === null) return null;
    const current = list.current?.state.current;
    if (current && pathOfRow(current) === peeked) return current;
    return sections.flatMap((s) => s.rows).find((r) => r.path === peeked && r.kind !== "view")?.id ?? null;
  }, [peeked, sections]);

  const keys = useListKeys({
    rows,
    pickable: true,
    mayPick: (id) => (tree.row(id) ? tree.row(id)!.kind === "note" : true),
    staysPicked: (id) => noteAt(useWorkspace.getState().notes, pathOfRow(id)) !== undefined,
    wentTo: (id) => {
      const to = wentTo(pathOfRow(id));
      return to === null ? null : `${id.slice(0, id.indexOf("|") + 1)}${to}`;
    },
    textOf: (id) => tree.row(id)?.title ?? "",
    prefetch: (id) => getReady(tree.row(id)?.path),
    peek,
    onPeek: (id) => {
      const row = id === null ? null : tree.row(id);
      if (id === null) usePeek.getState().close();
      else if (row && (row.kind === "note" || row.kind === "file")) usePeek.getState().open(row.path!, "side");
    },
    onOpen: (id, event) => {
      const row = tree.row(id);
      if (!row) return;
      const byKey = "key" in event;
      // Once something is picked, a click picks more.
      if (!byKey && keys.state.picked.size > 0 && row.kind === "note") return keys.pick(id);
      if (row.kind === "more") brought.current = { section: row.section, at: tree.section(id)!.rows.findIndex((r) => r.id === id) };
      openRow(row, event);
    },
    onOpenGroup: (head, event) => {
      const to = SECTION_VIEW[tree.section(head)!.id];
      if (to) openView(to, howFromPage(event));
      return to !== undefined;
    },
    onFold: (head, folded) => foldSection(tree.section(head)!.id, folded),
    onSide: (id, right) => {
      const section = tree.section(id);
      const row = tree.row(id);
      if (!section) return null;
      const next = (from: number) => section.rows.slice(from).find((r) => !SILENT.has(r.kind));
      if (!row) {
        if (section.folded === right) foldSection(section.id, !right);
        else if (right) return next(0)?.id ?? null;
        return null;
      }
      if (right) {
        if (!row.open) foldRow(row, true);
        const inside = row.open ? next(section.rows.indexOf(row) + 1) : undefined;
        return inside?.parent === row.id ? inside.id : null;
      }
      return row.open && foldRow(row, false) ? null : (row.parent ?? section.head);
    },
    onNew: (near) => {
      const row = near === null ? undefined : tree.row(near);
      const section = near === null ? undefined : tree.section(near);
      if (section && !row) acts.makes(section);
      else newNear(row ?? null, row?.parent ? (tree.row(row.parent) ?? null) : null);
    },
    onFilter: acts.filter,
    onMenu: acts.menu,
    headMenus: true,
    actions: { move: acts.move, tag: acts.tag, trash: acts.trash },
  });

  useLayoutEffect(() => {
    list.current = keys;
    const wait = brought.current;
    if (!wait) return;
    brought.current = null;
    const row = sections.find((s) => s.id === wait.section)?.rows[wait.at];
    if (row) keys.goTo(row.id, false);
  }, [keys, sections, tree]);

  // The open page is where the keys begin, until they have been somewhere else.
  const active = activeRow(tree)?.id;
  useLayoutEffect(() => {
    if (active && !keys.focused && keys.shape.at.has(active)) keys.adopt({ current: active, place: keys.shape.at.get(active)!, run: null });
  }, [keys, active]);

  const onKeyDown = (event: KeyboardEvent) => {
    const { current } = keys.state;
    if (event.target !== keys.el || current === null) return;
    const row = tree.row(current);
    const section = tree.section(current);
    const plain = !event.ctrlKey && !event.metaKey && !event.shiftKey;
    const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
    let done = false;
    if (event.key === "F2" && row) done = startRename(row);
    else if (plain && event.altKey && step && row && section) {
      stepRow(row, section, step);
      done = true;
    } else if (plain && event.altKey && step && section) {
      stepSection(section.id, sections.map((s) => s.id), step);
      done = true;
    } else if (plain && !event.altKey && event.key === "ArrowUp" && keys.shape.order.find((id) => keys.shape.where.has(id) || keys.shape.lanes[keys.shape.heads.get(id)!]!.folded) === current) {
      acts.above();
      done = true;
    } else if (event.key === " " && plain && !event.altKey && row && row.kind !== "note" && row.kind !== "file") {
      // Nothing to look at beside: a folder opens, as with Enter.
      openRow(row, event.nativeEvent);
      done = true;
    }
    if (done) event.preventDefault();
  };
  return { keys, onKeyDown };
}
