// The table view: cells edit in place by their property's type, and the last
// row makes a new page. The title column sticks to the left, the header to the
// top; columns sort, hide, move and resize, all saved with the view. Rows are
// windowed and memoised, so thousands of notes scroll and edit smoothly.
//
// The parts: useGrid (the active cell, ranges, editing), useRowKeys (the keys
// about rows), useRange (copy, clear, fill), useCellDrag and useColumnDrag (the
// pointer), useRowMenu, and Header, Body, NewRow and CalcFoot, which draw.

import "../../pages/editor/styles/tokens.css";
import "./table/table.css";
import "./table/cells.css";
import "./table/popups.css";

import "./table/subitems.css";
import "./table/group.css";
import "./table/selection.css";

import { useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";

import { isoDay } from "../../../lib/dates";
import type { NoteMeta, PropDef, TagView } from "../../../lib/vault/types";
import { PointMenu } from "../../../shell/PointMenu";
import { AcrossBar } from "../../../ui/AcrossBar";
import { PagesBar } from "../../pick/PagesBar";
import { usePageActions } from "../../pick/use-page-actions";
import { useWorkspace } from "../../workspace/store";
import { useUnsent, useUnsentAt } from "../../workspace/unsent";
import { useFrontActions } from "../in-front";
import { MadeContext } from "../use-membership";
import { addSubItem } from "./table/sub-moves";
import { openBeside } from "./beside";
import { countOf, cutRows, useEntries, useStay } from "./entries";
import { EntriesFoot } from "./EntriesFoot";
import { useNewPage } from "./new-page";
import { withShownOrder } from "./shown";
import { Body, Empty } from "./table/Body";
import { showsCalcs } from "./table/calc";
import { CalcFoot } from "./table/CalcFoot";
import { gridTemplate, tableColumns, widthOf, withWidth, type Column } from "./table/columns";
import { HEAD_HEIGHT, useLatest } from "./table/context";
import { displayClasses, rowHeightOf } from "./table/display";
import { groupId, groupSpec as specOf, groupValues, inheritedIds } from "./table/group";
import { Header } from "./table/Header";
import { usePeekOrder } from "../../peek/order";
import { canOrder } from "./table/manual-order";
import { NewRow, useFresh } from "./table/NewRow";
import { fillOf } from "./table/prefill";
import { ORDER_TYPE, RowToolsContext, type RowTools } from "./table/row-tools";
import { groupState, type GroupState } from "./table/rows-select";
import { cellId } from "./table/Row";
import { SchemaToolsContext, useSchemaTools } from "./table/schema-tools";
import { useCellDrag } from "./table/useCellDrag";
import { useColumnDrag } from "./table/useColumnDrag";
import { useGrid } from "./table/useGrid";
import { useGroups } from "./table/useGroups";
import { useManualOrder } from "./table/useManualOrder";
import { usePaste } from "./table/usePaste";
import { useRange } from "./table/useRange";
import { useRowKeys } from "./table/useRowKeys";
import { useRowMenu } from "./table/useRowMenu";
import { useSelection } from "./table/useSelection";
import { useSubTable } from "./table/useSubTable";
import { COLS_VAR, useResize } from "./table/useResize";
import { useScrollEdges, useScrollMemory, useWindow } from "./table/useWindow";
import type { ViewProps } from "./types";

const NO_PROPERTIES: PropDef[] = [];
const today = () => isoDay(new Date());

export function TableView(props: ViewProps) {
  // Another view of the tag is another table: its own active cell and place.
  return <Table key={props.view.name} {...props} />;
}

function Table(props: ViewProps) {
  const { tag, schema, view, notes: listed, pool, onChange, add, label, takeOut, reorder, saveProperties, inPage = false } = props;
  const scroller = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const idBase = useId();
  const columns = useMemo(() => tableColumns(view, schema), [view, schema]);
  const widths = useMemo(() => columns.map((c) => widthOf(view, c)), [columns, view]);
  // With sub-items the rows are the visible ones of a tree; else the notes as given.
  const sub = useSubTable(tag, view, listed, pool);
  // The first entries, in each group: everything from here on is about those shown.
  const entries = useEntries(tag, view, inPage);
  const spec = useMemo(() => specOf(view, schema), [view, schema]);
  const cut = useMemo(
    () => cutRows(sub.rows, sub.meta, spec && (() => (sub.meta ? inheritedIds(sub.meta, spec) : sub.rows.map((n) => groupId(n, spec)))), { most: entries.most, kept: entries.kept }),
    [sub.rows, sub.meta, spec, entries.most, entries.kept],
  );
  useStay(entries, sub.rows, cut.rows);
  // Grouped, the rows come group by group with a header row before each.
  const grouped = useGroups(tag, view, schema, columns, listed, pool, cut);
  const notes = grouped ? grouped.rows : cut.rows;
  usePeekOrder(useMemo(() => notes.map((note) => note.path), [notes]));
  const meta = grouped ? grouped.meta : cut.meta;
  const items = grouped ? grouped.items : null;
  const itemCount = items ? items.length : notes.length;
  const calcs = showsCalcs(view);
  const rowHeight = rowHeightOf(view);
  useScrollMemory(scroller, `${inPage ? "page " : ""}${tag.toLowerCase()}|${view.name}`);
  const span = useWindow(scroller, itemCount, rowHeight);
  const itemOf = grouped ? grouped.itemOf : null;
  const layout = useMemo(() => ({ rowHeight, itemOf, footHeight: calcs ? HEAD_HEIGHT : 0 }), [rowHeight, itemOf, calcs]);
  const grid = useGrid(scroller, foot, notes, columns, widths, layout);
  const schemaTools = useSchemaTools(schema, add ? null : tag, saveProperties);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const openMenu = useCallback((x: number, y: number) => setMenuAt({ x, y }), []);
  useLayoutEffect(() => {
    const ctx = grid.ctx;
    ctx.sub.current = sub.api;
    return () => {
      if (ctx.sub.current === sub.api) ctx.sub.current = null;
    };
  }, [grid.ctx, sub.api]);
  useScrollEdges(scroller);

  // Stable for the memoised header: the view saved is always the latest.
  const latest = useLatest({ view, onChange });
  const change = useCallback((next: TagView) => latest.current.onChange(next), [latest]);
  const saveWidth = useCallback(
    (column: Column, width: number) => {
      const { view, onChange } = latest.current;
      const next = withWidth(view, column, width);
      if (next !== view) onChange(next);
    },
    [latest],
  );
  const resize = useResize(scroller, columns, widths, saveWidth);
  const columnsNow = useLatest({ columns, schema });
  const moveTo = useCallback(
    (index: number, place: number) => {
      const { columns, schema } = columnsNow.current;
      const { view, onChange } = latest.current;
      onChange(withShownOrder(view, schema, columns[index]!.key, columns[place]?.key ?? null));
    },
    [latest, columnsNow],
  );
  const columnDrag = useColumnDrag(scroller, columns, widths, moveTo);

  // An editor whose row scrolled out of view (or left the view) closes.
  const { editing, stopEditing } = grid;
  useEffect(() => {
    if (!editing) return;
    const row = notes.findIndex((n) => n.path === editing.path);
    const pos = itemOf?.[row] ?? row;
    if (pos < span.start || pos >= span.end) stopEditing();
  }, [editing, notes, itemOf, span, stopEditing]);

  const [fresh, markFresh] = useFresh(notes, grid.reveal);

  const at = grid.at;
  const atPos = at ? (itemOf?.[at.row] ?? at.row) : -1;
  const drawn = at && atPos >= span.start && atPos < span.end ? at : null;

  // Picked rows (a checkbox, Shift ranges, Space, Shift+arrows) and the bar that acts on them.
  // A parent greyed because only a sub-item of it matches is not taken by "Select all" or a group's checkbox.
  const matching = useMemo(() => (cut.meta ? cut.rows.filter((_, i) => !cut.meta![i]?.dim) : cut.rows), [cut]);
  const selection = useSelection(cut.rows, notes, matching);
  const groupSpec = grouped?.spec ?? null;
  const groupPaths = useMemo(() => {
    if (!groupSpec) return null;
    const ids = cut.meta ? inheritedIds(cut.meta, groupSpec) : cut.rows.map((n) => groupId(n, groupSpec));
    const out = new Map<string | null, string[]>();
    cut.rows.forEach((n, i) => {
      if (cut.meta?.[i]?.dim) return;
      const id = ids[i] ?? null;
      const list = out.get(id);
      if (list) list.push(n.path);
      else out.set(id, [n.path]);
    });
    return out;
  }, [groupSpec, cut]);
  const count = useMemo(() => {
    const shut = new Set((items ?? []).flatMap((item) => (typeof item !== "number" && item.collapsed ? [item.id] : [])));
    return countOf([...cut.counts].flatMap(([id, count]) => (shut.has(id) ? [] : [count])));
  }, [items, cut]);
  const groupLatest = useLatest(groupPaths);
  const heads = useMemo(() => new Map((items ?? []).flatMap((item) => (typeof item === "number" ? [] : [[item.id, item.label] as const]))), [items]);
  const headsLatest = useLatest(heads);
  const pickGroup = useCallback((id: string | null) => selection.api.group(groupLatest.current?.get(id) ?? []), [selection.api, groupLatest]);
  const pickedOf = useCallback((id: string | null): GroupState => (selection.picked.paths.size === 0 ? "none" : groupState(selection.picked, groupPaths?.get(id) ?? [])), [selection.picked, groupPaths]);

  // With no sort, rows go in order by hand: a drag by the grip, or Alt+↑/↓ on the active row.
  const ordering = canOrder(view, { grouped: grouped !== null, subItems: view.sub_items === true, custom: add !== undefined && !reorder });
  const order = useManualOrder(tag, view, schema, notes, props);
  /** The row, or the picked rows when it is one of them. */
  const together = useLatest((path: string): string[] => (selection.picked.paths.has(path) ? selection.chosen.map((n) => n.path) : [path]));

  // What is done with a row: its keys, its menu and the bar for picked ones share one set of actions.
  const properties = schema?.properties ?? NO_PROPERTIES;
  const asked = usePageActions({ properties });
  const renameRow = ({ path }: NoteMeta) => {
    const row = notes.findIndex((n) => n.path === path);
    if (row < 0) return;
    grid.select({ row, col: 0 });
    grid.ctx.edit(path, "title");
  };
  const rowMenu = useRowMenu({ rename: renameRow, subItems: sub.entries, takeOut, asked, picked: selection.chosen, pick: (path) => selection.api.pick(path, false) });
  const tools = useMemo<RowTools>(
    () => ({
      pick: selection.api.pick,
      ordering,
      startDrag(event, note) {
        event.dataTransfer.setData(ORDER_TYPE, together.current(note.path).join("\n"));
        event.dataTransfer.effectAllowed = "move";
      },
      dropRows: order.dropRows,
      openSide: openBeside,
      menu: rowMenu.open,
    }),
    [selection.api, ordering, order.dropRows, rowMenu.open, together],
  );
  // The palette's way to the same actions (see tags/commands.ts).
  const activeNote = at ? notes[at.row] : undefined;
  useFrontActions("table", scroller, {
    selectAll: selection.api.selectAll,
    selectGroup: grouped && at && grouped.groupOf[at.row] !== undefined ? () => pickGroup(grouped.groupOf[at.row]!) : undefined,
    moveRow: ordering && activeNote ? (delta) => order.move(together.current(activeNote.path), delta) : undefined,
  });
  // A block copied from a spreadsheet pastes at the active cell.
  const onPaste = usePaste({ tag, view, schema, columns, rows: notes, box: grid.box, editing: editing !== null, add });
  const range = useRange(scroller, grid, notes, columns);
  const cellDrag = useCellDrag(scroller, grid, range.fillTo);

  // The field of the last row: closed, open, or open for one group.
  const words = `row ${tag.toLowerCase()} ${view.name}`;
  const [title, setTitle] = useUnsent(words);
  const [adding, setAdding, back] = useUnsentAt<{ group: string | null; label: string } | true>(words, title);
  const newPage = useNewPage(props);
  const told = useContext(MadeContext);
  const canAdd = (id: string | null) => groupSpec !== null && groupValues(groupSpec, id, today()) !== null;
  const addTo = useCallback((id: string | null) => setAdding({ group: id, label: headsLatest.current.get(id) ?? "" }), [headsLatest, setAdding]);
  const onNew = (near: number | null) => {
    const id = grouped && near !== null ? grouped.groupOf[near] : undefined;
    if (id !== undefined && canAdd(id)) addTo(id);
    else setAdding(true);
  };
  const make = async (title: string): Promise<string | null> => {
    if (sub.under) {
      const { under } = sub;
      const made = await addSubItem(tag, under, title, add ? {} : fillOf(view, schema), add).catch((err: unknown) => {
        useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed");
        return null;
      });
      if (made) told(made);
      return made;
    }
    const into = adding !== true && adding && groupSpec ? (groupValues(groupSpec, adding.group, today()) ?? {}) : {};
    return (await newPage(title, into))?.path ?? null;
  };
  const closeNew = (back: boolean, last: string | null) => {
    setAdding(null);
    sub.clearUnder();
    if (!back) return;
    const row = last === null ? -1 : notes.findIndex((n) => n.path === last);
    if (notes.length > 0) grid.select({ row: row >= 0 ? row : (at?.row ?? notes.length - 1), col: 0 });
    grid.focus();
  };
  const rowKeys = useRowKeys({ scroller, grid, rows: notes, selection, asked, onNew });

  // Ctrl+Shift+↑ shuts the active row's group, Ctrl+Shift+↓ opens every group.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const fold = grouped && event.target === event.currentTarget && (event.ctrlKey || event.metaKey) && event.shiftKey;
    if (fold && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      if (event.key === "ArrowDown") grouped.setAll(false);
      else if (at && grouped.groupOf[at.row] !== undefined) grouped.fold(grouped.groupOf[at.row]!, true);
      return;
    }
    // Ctrl+Shift+Space picks (or lets go of) every row of the active row's group.
    if (fold && event.key === " " && at && grouped.groupOf[at.row] !== undefined) {
      event.preventDefault();
      pickGroup(grouped.groupOf[at.row]!);
      return;
    }
    const onGrid = event.target === event.currentTarget && !editing;
    const ctrl = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
    const note = onGrid && at ? notes[at.row] : undefined;
    if (note && (event.key === "ArrowUp" || event.key === "ArrowDown") && event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey && ordering) {
      // Alt+↑/↓ moves the row one place, picked rows together; the active cell goes with it.
      event.preventDefault();
      order.move(together.current(note.path), event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (note && ctrl && event.key.toLowerCase() === "d") {
      event.preventDefault();
      if (!event.repeat) range.fillDown();
      return;
    }
    if (note && grid.ranged && (event.key === "Delete" || event.key === "Backspace") && !ctrl && !event.altKey) {
      event.preventDefault();
      if (!event.repeat) range.clear();
      return;
    }
    // Down from the last row goes on to the next ones, or to the new one; a held key stops at the end.
    if (onGrid && event.key === "ArrowDown" && !event.shiftKey && !ctrl && !event.altKey && !event.repeat && (at ? at.row === notes.length - 1 : notes.length === 0)) {
      event.preventDefault();
      if (count.left > 0) entries.more();
      else setAdding(true);
      return;
    }
    if (rowKeys.onKeyDown(event)) return;
    grid.onKeyDown(event);
  };
  return (
    <RowToolsContext.Provider value={tools}>
      <SchemaToolsContext.Provider value={schemaTools}>
      <div className={`kasten-table${displayClasses(view)}${inPage ? " is-in-page" : ""}${selection.picked.paths.size > 0 ? " has-picks" : ""}`} style={{ "--row-h": `${rowHeight}px` } as CSSProperties}>
        <p id={`${idBase}-keys`} className="sr-only">
          Arrow keys and Tab move between cells, and Shift with the arrows picks a range of them. Enter edits a cell and opens a title. Escape goes from the cell to its row, and then leaves the table. Control and Space
          picks the row. The down arrow on the last row makes a new one.
          {ordering && " Alt with the up or down arrow moves the row."}
          {grouped && " Control and Shift with the up arrow fold the row’s group; with the down arrow they open every group. Control and Shift with Space pick every row of the group."}
        </p>
        <div
          ref={scroller}
          role="grid"
          aria-label={label ?? `Notes tagged #${tag}`}
          aria-rowcount={itemCount + 2 + (calcs ? 1 : 0)}
          aria-colcount={columns.length}
          aria-describedby={`${idBase}-keys`}
          aria-activedescendant={drawn ? cellId(idBase, drawn.row, drawn.col) : undefined}
          tabIndex={0}
          className={`kasten-table-scroll${inPage ? " ui-across-box" : ""}`}
          data-in-page={inPage ? "" : undefined}
          style={{ [COLS_VAR]: gridTemplate(widths) } as CSSProperties}
          aria-multiselectable="true"
          onKeyDown={onKeyDown}
          onKeyUp={rowKeys.onKeyUp}
          onPointerDown={cellDrag.onPointerDown}
          onContextMenu={(e) => {
            // The menu key: a click with the right button has a row under it.
            if (e.target !== e.currentTarget || e.nativeEvent.button === 2 || e.ctrlKey || !activeNote) return;
            e.preventDefault();
            const cell = document.getElementById(cellId(idBase, at!.row, at!.col)) ?? e.currentTarget;
            const place = cell.getBoundingClientRect();
            rowMenu.open(activeNote, place.left + 24, place.bottom);
          }}
          onPaste={onPaste}
          onFocus={grid.onFocus}
        >
          <Header columns={columns} widths={widths} view={view} schema={schema} change={change} resize={resize} drag={columnDrag} />
          {itemCount === 0 ? (
            <Empty tag={tag} filtered={(view.filter?.length ?? 0) > 0} searched={props.searched === true} custom={label !== undefined} />
          ) : (
            <Body
              notes={notes}
              meta={meta}
              items={items}
              grouped={grouped}
              openMenu={openMenu}
              count={itemCount}
              rowHeight={rowHeight}
              span={span}
              columns={columns}
              at={at}
              box={grid.box}
              ranged={grid.ranged}
              fillTo={cellDrag.fillTo}
              editing={editing}
              fresh={fresh}
              ctx={grid.ctx}
              idBase={idBase}
              picked={selection.picked.paths}
              stateOf={pickedOf}
              pickGroup={pickGroup}
              canAdd={canAdd}
              addTo={addTo}
            />
          )}
          <NewRow
            title={title}
            setTitle={setTitle}
            back={back}
            footRef={foot}
            into={add ? (label ?? tag) : `#${tag}`}
            tagged={!add}
            open={adding !== null || sub.under !== null}
            onOpen={() => setAdding(true)}
            onClose={closeNew}
            make={make}
            onAdded={markFresh}
            count={sub.count}
            pos={itemCount}
            under={sub.under}
            group={adding !== true && adding ? adding.label : null}
          />
          {selection.chosen.length > 0 && !inPage && <div aria-hidden="true" className="kasten-table-bar-room" />}
          {calcs && <CalcFoot columns={columns} view={view} notes={listed} pos={itemCount + 1} change={change} />}
        </div>
        {inPage && <AcrossBar of={scroller} />}
        <EntriesFoot entries={entries} count={count} view={view} inPage={inPage} onChange={change} />
        {rowMenu.menu}
        {menuAt && grouped && (
          <PointMenu
            x={menuAt.x}
            y={menuAt.y}
            label="Options for the groups"
            onClose={() => setMenuAt(null)}
            items={[
              { label: "Collapse all groups", onSelect: () => grouped.setAll(true) },
              { label: "Expand all groups", hint: "Ctrl+Shift+↓", onSelect: () => grouped.setAll(false) },
            ]}
          />
        )}
      </div>
      <PagesBar rows={selection.chosen} total={matching.length} onPickAll={selection.api.selectAll} onClear={selection.api.clear} properties={properties} noun="row" place={inPage ? "under" : "over"} asked={asked} takeOut={takeOut} />
      </SchemaToolsContext.Provider>
    </RowToolsContext.Provider>
  );
}
