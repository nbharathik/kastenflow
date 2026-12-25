// Arranging a list or a gallery by hand: a row dragged into another group
// takes that group's value, one property with one Undo; in a view with no sort
// it lands before or after another row, and Alt with an arrow moves it one
// place. What the pointer is over is marked in the page itself (`data-drop`),
// so a drag redraws nothing. Pages dragged in from elsewhere are left to the
// database around the list, which adds them.

import { useMemo, useRef, type DragEvent, type KeyboardEvent } from "react";

import { droppedAt } from "../../../../lib/drop";
import type { NoteMeta } from "../../../../lib/vault/types";
import type { ListKeys } from "../../../../ui/useListKeys";
import { dragNotes, draggedNotes } from "../../../workspace/drag";
import { titleOf } from "../../../workspace/names";
import { useWorkspace } from "../../../workspace/store";
import { setCell } from "../../save-value";
import { runAndTell } from "../table/bulk-run";
import { sameValue } from "../table/format";
import type { GroupSpec } from "../table/group";
import { canOrder, dropIndex, MAX_ORDER, reorderIds } from "../table/manual-order";
import { useManualOrder } from "../table/useManualOrder";
import type { ViewProps } from "../types";
import { valueToMove, type PageGroup } from "./groups";
import type { ListHandlers } from "./use-page-list";

interface Args {
  props: ViewProps;
  spec: GroupSpec | null;
  groups: readonly PageGroup[] | null;
  notes: readonly NoteMeta[];
  byPath: ReadonlyMap<string, NoteMeta>;
  keys: ListKeys;
}

/** Gives the pages the group's value: one page as one change, several as one commit, each with its notice and Undo. */
async function moveInto(group: PageGroup, pages: readonly NoteMeta[], spec: GroupSpec, schema: ViewProps["schema"]): Promise<void> {
  const moves = pages.flatMap((note) => {
    const value = valueToMove(note, spec, group.id, schema);
    return value === undefined || sameValue(note.props[spec.key], value) ? [] : [{ note, value }];
  });
  if (moves.length === 0) return;
  if (moves.length === 1) return void (await setCell(moves[0]!.note.path, spec.key, moves[0]!.value, `Moved “${titleOf(moves[0]!.note)}” to ${group.label}`));
  if (moves.length > 100) return useWorkspace.getState().toast("Up to 100 pages can be dragged at once. Use Set property in the bar for more.");
  await runAndTell(
    moves.map(({ note, value }) => ({ kind: "update_props", path: note.path, props: { [spec.key]: value } })),
    `Move ${moves.length} pages to ${group.label}`,
    moves.map(({ note }) => note.path),
    `Moved ${moves.length} pages to ${group.label}`,
    "Put the pages back",
  );
}

export function useArrange(args: Args): ListHandlers {
  const { props, groups, notes } = args;
  const { tag, view, schema, add, reorder } = props;
  const byTag = useManualOrder(tag, view, schema, notes);
  const ordering = canOrder({ ...view, type: "table" }, { grouped: groups !== null, subItems: false, custom: add !== undefined && !reorder });
  const latest = useRef({ ...args, byTag, ordering });
  latest.current = { ...args, byTag, ordering };

  return useMemo<ListHandlers>(() => {
    /** The pages a drag of this list carries. */
    let mine: readonly string[] | null = null;
    let marked: HTMLElement | null = null;
    const mark = (el: HTMLElement | null, how = "") => {
      if (marked !== el) marked?.removeAttribute("data-drop");
      marked = el;
      if (el && el.dataset.drop !== how) el.dataset.drop = how;
    };
    // Only while it is this list's own pages that are carried.
    const own = () => mine !== null && draggedNotes() === mine;

    /** Puts the page at `path` in place `to` of those shown. */
    const place = (from: number, to: number) => {
      const { notes, props } = latest.current;
      if (from < 0 || from === to || to < 0 || to >= notes.length) return;
      if (!props.reorder) return latest.current.byTag.move(notes[from]!, (to - from) as -1 | 1);
      // By their paths: such a source needs no ids. Pages a filter hides keep their places.
      const named = (list: readonly NoteMeta[]) => list.map((n) => ({ ...n, id: n.path }));
      const paths = reorderIds(named(props.pool ?? notes), named(notes), from, to);
      if (paths) props.reorder(paths);
      else useWorkspace.getState().toast(`Up to ${MAX_ORDER.toLocaleString()} pages can be put in order by hand.`);
    };

    /** What the pointer is over, and what letting go there does; null for nothing. */
    const landing = (event: DragEvent<HTMLElement>): { el: HTMLElement; how: string; run(): void } | null => {
      const { groups, notes, byPath, spec, props, ordering } = latest.current;
      const target = event.target as HTMLElement;
      if (groups && spec) {
        const el = target.closest<HTMLElement>(".ui-group");
        const head = el?.querySelector<HTMLElement>("[data-row]")?.dataset.row;
        const group = groups.find((g) => g.head === head);
        if (!el || !group) return null;
        const here = new Set(group.paths);
        const pages = mine!.flatMap((path) => (here.has(path) ? [] : (byPath.get(path) ?? [])));
        if (pages.length === 0 || valueToMove(pages[0]!, spec, group.id, props.schema) === undefined) return null;
        return { el, how: "into", run: () => void moveInto(group, pages, spec, props.schema) };
      }
      const el = target.closest<HTMLElement>("[data-row]");
      const over = el?.dataset.row;
      if (!ordering || !el || !over || mine!.length !== 1 || over === mine![0]) return null;
      const box = el.getBoundingClientRect();
      // Cards stand side by side, rows one under the other.
      const after = el.hasAttribute("data-card") ? event.clientX > box.left + box.width / 2 : event.clientY > box.top + box.height / 2;
      const from = notes.findIndex((n) => n.path === mine![0]);
      const to = dropIndex(from, notes.findIndex((n) => n.path === over), after);
      if (from < 0 || to === from) return null;
      return {
        el,
        how: after ? "after" : "before",
        run: () => (props.reorder ? place(from, to) : latest.current.byTag.dropRow(notes[from]!.path, byPath.get(over)!, after)),
      };
    };

    return {
      onDragStart(event) {
        const { keys, byPath } = latest.current;
        const path = (event.target as HTMLElement).closest<HTMLElement>("[data-row]")?.dataset.row;
        if (!path || !byPath.has(path)) return;
        const paths = keys.state.picked.has(path) ? keys.subjects() : [path];
        dragNotes(event, paths);
        mine = paths;
      },
      // The database around the list would offer to add pages it has already.
      onDragEnter: (event) => void (own() && event.stopPropagation()),
      onDragLeave(event) {
        if (!own()) return;
        event.stopPropagation();
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) mark(null);
      },
      onDragOver(event) {
        if (!own()) return;
        event.stopPropagation();
        const land = landing(event);
        mark(land?.el ?? null, land?.how);
        if (!land) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
      },
      onDrop(event) {
        if (!own()) return;
        event.preventDefault();
        event.stopPropagation();
        const land = landing(event);
        mark(null);
        const path = mine![0]!;
        mine = null;
        if (!land) return;
        // It slides to its place from where it was let go.
        const box = event.currentTarget.querySelector(`[data-row="${CSS.escape(path)}"]`)?.getBoundingClientRect();
        if (box) droppedAt(path, { x: land.el.hasAttribute("data-card") ? event.clientX - box.width / 2 : undefined, y: event.clientY - box.height / 2 });
        land.run();
      },
      onDragEnd() {
        mark(null);
        mine = null;
      },
      onKeyDown(event: KeyboardEvent<HTMLElement>) {
        const { keys, notes, ordering } = latest.current;
        const by = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
        if (!ordering || by === 0 || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.target !== event.currentTarget) return;
        event.preventDefault();
        const from = notes.findIndex((n) => n.path === keys.state.current);
        if (from >= 0) place(from, from + by);
      },
    };
  }, []);
}
