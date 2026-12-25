// The rows in view, between spacers as tall as the rows not drawn, and what
// stands there when there are none.

import { useMemo, useRef } from "react";

import { useFlip } from "../../../../lib/flip";
import { useFoldGlide } from "../../../../lib/fold-glide";
import type { NoteMeta } from "../../../../lib/vault/types";
import { Icon } from "../../../../ui/Icon";
import { CAPTURES_TAG } from "../../../extension/captures";
import type { Column } from "./columns";
import type { TableCtx } from "./context";
import type { CellAt, Span } from "./grid";
import { GroupRow } from "./GroupRow";
import type { Box } from "./ranges";
import { Row } from "./Row";
import type { GroupState } from "./rows-select";
import type { FlatRow } from "./subitems";
import type { Editing } from "./useGrid";
import type { Grouped, Item } from "./useGroups";

interface BodyProps {
  notes: readonly NoteMeta[];
  /** Each row's depth, fold and greying, in step with `notes`; null without sub-items. */
  meta: readonly FlatRow[] | null;
  /** Rows and group headers in the order drawn, when the table is grouped. */
  items: readonly Item[] | null;
  grouped: Grouped | null;
  openMenu(x: number, y: number): void;
  /** How many places there are to draw: rows and group headers. */
  count: number;
  rowHeight: number;
  span: Span;
  columns: Column[];
  at: CellAt | null;
  /** The cells picked, and whether they are more than the active one. */
  box: Box | null;
  ranged: boolean;
  /** The last row a drag of the corner reaches now, or null. */
  fillTo: number | null;
  editing: Editing | null;
  fresh: string | null;
  ctx: TableCtx;
  idBase: string;
  /** The paths of the picked rows. */
  picked: ReadonlySet<string>;
  /** How much of a group is picked, and its checkbox. */
  stateOf(id: string | null): GroupState;
  pickGroup(id: string | null): void;
  /** Whether a page can be made in a group, and its "+". */
  canAdd(id: string | null): boolean;
  addTo(id: string | null): void;
}

export function Body(props: BodyProps) {
  const { notes, meta, items, grouped, openMenu, count, rowHeight, span, columns, at, box, ranged, fillTo, editing, fresh, ctx, idBase, picked, stateOf, pickGroup, canAdd, addTo } = props;
  const start = Math.min(span.start, count);
  const end = Math.min(span.end, count);
  // A group or a row with sub-items folds: the rows under it slide, and what stands under the table.
  const body = useRef<HTMLDivElement>(null);
  const folds = useMemo(() => (items ? items.flatMap((item) => (typeof item === "number" ? [] : `${item.id}${item.collapsed ? "-" : "+"}`)) : (meta ?? []).flatMap((m) => (m.fold === "open" ? m.note.path : []))).join("\n"), [items, meta]);
  // So does a row that gets another place, by hand or by the sort.
  const places = useMemo(() => ({ folds, notes }), [folds, notes]);
  useFlip(body, places);
  useFoldGlide(body, true, { stage: folds, head: "box", flips: true });
  const rows = [];
  for (let pos = start; pos < end; pos++) {
    const item = items ? items[pos]! : pos;
    if (typeof item !== "number") {
      rows.push(
        <GroupRow
          key={`g:${item.id === null ? "" : `v:${item.id}`}`}
          head={item}
          spec={grouped!.spec}
          columns={columns}
          pos={pos}
          toggle={grouped!.toggle}
          menu={openMenu}
          picked={stateOf(item.id)}
          pick={pickGroup}
          add={canAdd(item.id) ? addTo : undefined}
        />,
      );
      continue;
    }
    const row = item;
    const note = notes[row]!;
    const mine = editing?.path === note.path ? editing : null;
    const place = meta?.[row];
    const filling = box !== null && fillTo !== null && row > box.bottom && row <= fillTo;
    const inBox = filling || (ranged && box !== null && row >= box.top && row <= box.bottom);
    rows.push(
      <Row
        key={note.path}
        note={note}
        depth={place?.depth ?? 0}
        fold={place?.fold ?? "none"}
        dim={place?.dim ?? false}
        row={row}
        pos={pos}
        columns={columns}
        activeCol={at?.row === row ? at.col : -1}
        editingKey={mine?.key ?? null}
        seed={mine?.seed ?? null}
        fresh={note.path === fresh}
        ctx={ctx}
        idBase={idBase}
        selected={picked.has(note.path)}
        left={inBox ? box!.left : -1}
        right={inBox ? box!.right : -1}
        filling={filling}
        corner={box?.bottom === row ? box.right : -1}
      />,
    );
  }
  return (
    <div ref={body} role="rowgroup" className="kasten-table-body" style={{ paddingTop: start * rowHeight, paddingBottom: (count - end) * rowHeight }}>
      {rows}
    </div>
  );
}

function emptyWords(tag: string, filtered: boolean, custom: boolean): string {
  if (filtered) return "No notes match this view’s filters.";
  if (custom) return "Nothing in this table yet. Add the first page with New below.";
  // Captures come from the web, not from New.
  if (tag === CAPTURES_TAG) return "Nothing saved from the web yet. Put a page’s address into a quick note, or save it from a browser tab or the browser extension.";
  return "No notes carry this tag yet. Add the first with New below.";
}

/** `custom`: a table that is not one tag's (a project's saved table), so no tag is to blame. */
export function Empty({ tag, filtered, searched, custom }: { tag: string; filtered: boolean; searched: boolean; custom: boolean }) {
  return (
    <div role="row" className="kasten-table-empty-row">
      <div role="gridcell" className="kasten-table-empty">
        <span aria-hidden="true" className="kasten-table-empty-icon">
          <Icon name="table" className="size-5" />
        </span>
        {searched ? "No page holds what you search for." : emptyWords(tag, filtered, custom)}
      </div>
    </div>
  );
}
