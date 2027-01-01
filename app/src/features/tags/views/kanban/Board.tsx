// The kanban board: the pages in a column per option of a select property,
// each column in the view's order. It is one list for the keyboard
// (useListKeys with columns), so moving, opening, picking and acting are as in
// every list. A card dragged to another column, or moved with Alt+← and
// Alt+→, gets that column's value; dragged between two others, or moved with
// Alt+↑ and Alt+↓, it keeps that place while the view has no sort.

import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { dayFrom } from "../../../../lib/dates";
import type { NoteMeta, PropDef, TagView } from "../../../../lib/vault/types";
import { AcrossBar } from "../../../../ui/AcrossBar";
import { RowList } from "../../../../ui/RowList";
import { useListKeys, useListState, type ListKeys } from "../../../../ui/useListKeys";
import { PagesBar } from "../../../pick/PagesBar";
import { usePageActions, type PageActions } from "../../../pick/use-page-actions";
import { propOf } from "../../../panel/properties/values";
import { titleOf } from "../../../workspace/names";
import { howFromView, useWorkspace } from "../../../workspace/store";
import { inFront } from "../../in-front";
import { applyView, columnsOf, filterView, notesWith, type Column } from "../../model";
import { strays } from "../../save-value";
import { withRevealed } from "../../use-membership";
import { useListPeek } from "../../../peek/order";
import { openBeside } from "../beside";
import { countOf, firstOf, useEntries, useStay } from "../entries";
import { EntriesFoot } from "../EntriesFoot";
import { PageRowMenu, type RowMenuAt } from "../list/PageRowMenu";
import type { RowApi } from "../list/use-page-list";
import { useTyping, withFreshLast, type Typing } from "../list/use-typing";
import { shownDefs } from "../shown";
import { useSchemaTools } from "../table/schema-tools";
import type { ViewProps } from "../types";
import type { CardLook } from "./Card";
import { BoardColumn } from "./Column";
import { BoardContext, type BoardShared } from "./context";
import type { Spot } from "./gap";
import { ghostOf, type Ghost } from "./ghost";
import { columnMenu } from "./menu";
import { NewColumn } from "./NewColumn";
import { colorDef, columnKey, fromValue, labelOf, NO_VALUE, stepColumn, steadyColumns, takesCards, withPending, type Pending } from "./model";
import { canPlace, inOrder, placeBySort, placed } from "./place";
import { boardPreview, hidesEmpty, withHideEmpty } from "./settings";
import { useCardDrag } from "./use-drag";
import { useMoves, type MoveTarget } from "./use-moves";
import { usePlacing, type NewOrder } from "./use-place";

const valueIn = (columns: readonly Column[], key: string) => columns.find((c) => columnKey(c.value) === key);
const footOf = (foot: ViewProps["foot"], { value }: Column) => (value === null ? undefined : foot?.get(value));
const columnOf = (columns: readonly Column[], path: string) => columns.find((c) => c.notes.some((n) => n.path === path));

/** What the note holds, when it could not be set again by hand: an option that is gone, a list, a number. */
function strayValue(note: NoteMeta, def: PropDef): unknown {
  const raw = propOf(note.props, def.key) ?? "";
  return raw !== "" && (typeof raw !== "string" || strays(def, raw)) ? raw : undefined;
}

/** The pages with what is on its way applied: values, and an order by hand. */
export function shownNow(notes: NoteMeta[], pending: Pending, order: readonly string[] | null, { view, schema, reorder }: Pick<ViewProps, "view" | "schema" | "reorder">): NoteMeta[] {
  if (pending.size === 0 && !order) return notes;
  const moved = withPending(notes, pending);
  // An order of the source's own is the one it gave, which the view does not know.
  const kept = order ?? (reorder && !view.sort?.length ? notes.map((n) => n.path) : null);
  // Cards shown although the filters hide them stay in sight.
  const held = new Set(filterView(notes, view, schema));
  // The order hangs on nothing that moves: the pages stand in it already.
  const keys = new Set([...pending.values()].map((move) => move.key));
  const inPlace = held.size === notes.length && !view.sort?.some((sort) => keys.has(sort.key));
  const passing = withRevealed((inPlace ? filterView : applyView)(moved, view, schema), moved, notes.filter((n) => !held.has(n)).map((n) => n.path));
  return kept ? inOrder(passing, kept) : passing;
}

export function Board(props: ViewProps & { def: PropDef }) {
  const { tag, schema, view, notes: given, onChange, def, bare = false, inPage = false, add, reorder, takeOut, label, foot, saveProperties } = props;
  const tools = useSchemaTools(schema, add ? null : tag, saveProperties);
  const moves = useMoves();
  const { move } = moves;
  const targetOf = (note: NoteMeta): MoveTarget => {
    const from = fromValue(note, def.key);
    return { path: note.path, key: def.key, title: titleOf(note), from, fromLabel: labelOf(from, def), stray: strayValue(note, def) };
  };
  const placing = usePlacing({
    tag,
    view,
    onChange,
    reorder,
    moveOne(note, value, to) {
      move(targetOf(note), { value, label: to });
    },
  });
  const typing = useTyping(
    props,
    useCallback((head: string) => ({ [def.key]: head === NO_VALUE ? null : (def.options.find((o) => columnKey(o) === head) ?? head) }), [def]),
  );
  const pending = useMemo(() => (placing.held.size === 0 ? moves.pending : new Map([...moves.pending, ...placing.held])), [moves.pending, placing.held]);
  const all = useMemo(() => withFreshLast(shownNow(given, pending, placing.order, { view, schema, reorder }), typing.fresh), [given, pending, placing.order, view, schema, reorder, typing.fresh]);
  const steady = useRef<Column[]>([]);
  const whole = useMemo(() => (steady.current = steadyColumns(steady.current, columnsOf(all, def))), [all, def]);
  const totals = useMemo(() => new Map(whole.map((c) => [columnKey(c.value), c.notes.length])), [whole]);
  // The first cards of each column: everything from here on is about those shown. A column cut before is the same object again, so that it is not drawn for nothing.
  const entries = useEntries(tag, view, inPage);
  const { most, kept } = entries;
  const cuts = useRef({ most, kept, of: new WeakMap<Column, Column>() });
  const columns = useMemo(() => {
    if (cuts.current.most !== most || cuts.current.kept !== kept) cuts.current = { most, kept, of: new WeakMap() };
    const { of } = cuts.current;
    return whole.map((column) => {
      if (column.notes.length <= most) return column;
      const cut = of.get(column) ?? { ...column, notes: [...firstOf(column.notes, { most, kept }, (n) => n.path)] };
      of.set(column, cut);
      return cut;
    });
  }, [whole, most, kept]);
  const notes = useMemo(() => columns.flatMap((c) => c.notes), [columns]);
  useStay(entries, all, notes);
  const hiding = hidesEmpty(view);
  // All of them where none has a card: an empty board is a place to begin.
  const drawn = useMemo(() => {
    const full = columns.filter((c) => c.notes.length > 0 || (footOf(foot, c)?.count ?? 0) > 0 || columnKey(c.value) === typing.at);
    return hiding && full.length > 0 ? full : columns;
  }, [columns, hiding, typing.at, foot]);

  const today = dayFrom(0);
  const known = useRef<CardLook | null>(null);
  // The same object while it says the same: saving a view makes a new schema object, and the cards need not redraw for it.
  const look = useMemo(() => {
    const next = { defs: shownDefs(view, schema), preview: boardPreview(view), colorBy: colorDef(view, schema), today };
    return (known.current = known.current && JSON.stringify(known.current) === JSON.stringify(next) ? known.current : next);
  }, [view, schema, today]);
  const properties = schema?.properties;
  const free = useMemo(() => canPlace(view, { schema, add, reorder }, given), [view, schema, add, reorder, given]);

  const root = useRef<HTMLDivElement>(null);
  const hint = useId();
  const [menuAt, setMenuAt] = useState<RowMenuAt | null>(null);
  const asked = usePageActions({ properties });
  const [main, setMain] = useState(false);
  // The one list its view is about hears its keys before it was clicked. One that stands in a page with others waits for a click.
  useLayoutEffect(() => {
    setMain(!bare && root.current !== null && !root.current.closest(".kasten-page-editor"));
  }, [bare]);
  const rows = useMemo(() => drawn.map((c) => ({ id: `column ${columnKey(c.value)}`, items: c.notes.map((n) => n.path) })), [drawn]);
  const beside = useListPeek(useMemo(() => rows.flatMap((c) => c.items), [rows]));
  const byPath = useMemo(() => new Map(all.map((n) => [n.path, n])), [all]);
  const openField = typing.open;
  const keys = useListKeys({
    rows,
    layout: "board",
    main,
    pickable: true,
    onOpen: (path, event) => useWorkspace.getState().openPath(path, howFromView(event)),
    ...beside,
    onNew: (near) => {
      const column = (near && columnOf(drawn, near)) || drawn.find((c) => takesCards(c.value, def));
      if (column) openField(columnKey(column.value));
    },
    onFilter: () => inFront("bar")?.filter?.(),
    actions: asked.actions,
    // A picked card's menu is for all that are picked.
    onMenu: (path, at) => setMenuAt({ paths: keys.state.picked.has(path) ? keys.subjects() : [path], ...at }),
    textOf: (path) => {
      const note = byPath.get(path);
      return note ? titleOf(note) : "";
    },
  });

  const latest = useRef({ props, columns, drawn, all, byPath, entries, land: placing.land, move, order: placing.order });
  useLayoutEffect(() => {
    latest.current = { props, columns, drawn, all, byPath, entries, land: placing.land, move, order: placing.order };
  });

  /** The order of all pages once the cards stand at the spot, for the view or its source to keep; null when none is kept or nothing changes. */
  const orderAt = useCallback((paths: readonly string[], spot: Spot | null): NewOrder | null => {
    const { props, all, order } = latest.current;
    const { tag, view, schema, pool, reorder } = props;
    if (!spot || !canPlace(view, props, all)) return null;
    // Every page in its order now, filters aside, so that a hidden one keeps its place.
    const every = reorder ? (pool ?? all) : applyView(notesWith(useWorkspace.getState().notes, tag), { ...view, filter: [] }, schema);
    const whole = order ? inOrder(every, order) : every;
    const next = placed(whole.map((n) => n.path), paths, spot);
    if (!next) return null;
    if (reorder) return { paths: next, ids: null };
    const ids = new Map(whole.map((n) => [n.path, n.id]));
    return { paths: next, ids: next.flatMap((path) => ids.get(path) ?? []) };
  }, []);

  const drop = useCallback(
    (paths: readonly string[], to: string, spot: Spot | null, later = false) => {
      const { props, columns, byPath, entries, land } = latest.current;
      const { key } = props.def;
      const target = valueIn(columns, to);
      if (!target || !takesCards(target.value, props.def)) return;
      const cards = paths.flatMap((path) => byPath.get(path) ?? []);
      const going = cards.filter((note) => columnKey(fromValue(note, key)) !== to);
      // Let go under the last card shown, they stand after those a column shows.
      if (entries.most !== Infinity) entries.hold(paths);
      land({ cards, moves: going, key, value: target.value, label: target.label, order: orderAt(paths, spot) }, later);
    },
    [orderAt],
  );

  const { press, redrawn } = useCardDrag(root, {
    carries(path) {
      const { picked } = keys.state;
      return picked.has(path) ? notes.filter((n) => picked.has(n.path)).map((n) => n.path) : [path];
    },
    free: () => free,
    own(path, to) {
      const [note, column] = [byPath.get(path), valueIn(columns, to)];
      if (!note || !column) return null;
      const others = column.notes.filter((n) => n.path !== path);
      const at = reorder ? null : placeBySort(others, note, def.key, column.value, view, schema);
      return at === null ? null : { before: others[at]?.path ?? null, after: others[at - 1]?.path ?? null };
    },
    drop(paths, to, spot) {
      drop(paths, to, spot);
      if (paths.length === 1) keys.stand(paths[0]!);
    },
  });

  // A card moved by the keys is looked after: it stays in view.
  const shown = useRef<string | null>(null);
  /** Its copy, which glides over to the next column: a column shows nothing beyond its own edge. */
  const gliding = useRef<Ghost | null>(null);
  useLayoutEffect(() => () => gliding.current?.drop(), []);
  const cardAt = (path: string) => root.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(path)}"]`) ?? null;
  /** Alt with an arrow moves the current card: to the next column, or one place in its own. */
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const dir = /^Arrow(Left|Right|Up|Down)$/.exec(event.key)?.[1];
    const path = keys.state.current;
    if (!dir || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || (event.target as HTMLElement).closest("input")) return;
    // Alt+← and Alt+→ belong to the board: the window's Back and Forward never see them.
    event.preventDefault();
    event.stopPropagation();
    const here = path === null ? undefined : columnOf(drawn, path);
    if (path === null || !here) return;
    const at = here.notes.findIndex((n) => n.path === path);
    keys.byKeys(true);
    if (dir === "Up" || dir === "Down") {
      const others = here.notes.filter((n) => n.path !== path);
      const to = at + (dir === "Up" ? -1 : 1);
      if (to < 0 || to > others.length || !free) return;
      drop([path], columnKey(here.value), { before: others[to]?.path ?? null, after: others[to - 1]?.path ?? null }, true);
    } else {
      const to = stepColumn(columns, columns.indexOf(here), dir === "Left" ? -1 : 1, def);
      if (to === null) return;
      const { value, label } = columns[to]!;
      gliding.current?.drop();
      const card = cardAt(path);
      gliding.current = card && ghostOf(card, 1);
      move(targetOf(here.notes[at]!), { value, label }, true);
    }
    shown.current = path;
  };
  useLayoutEffect(() => {
    if (shown.current === null) return;
    const path = shown.current;
    shown.current = null;
    keys.reveal(path);
    const ghost = gliding.current;
    if (!ghost) return;
    const card = cardAt(path);
    const slot = card?.closest<HTMLElement>("[data-flip]");
    slot?.setAttribute("data-landing", "");
    ghost.settle(card, () => {
      slot?.removeAttribute("data-landing");
      if (gliding.current === ghost) gliding.current = null;
    });
  });

  const api = useMemo<RowApi>(
    () => ({
      beside(path) {
        keys.goTo(path);
        openBeside(path);
      },
      menu: (path, at) => keys.options.onMenu?.(path, at),
    }),
    [keys],
  );
  const shared = useMemo<BoardShared>(() => ({ keys, api, press, redrawn, still: () => root.current?.hasAttribute("data-dropping") === true }), [keys, api, press, redrawn]);
  const change = useCallback((next: TagView) => latest.current.props.onChange(next), []);
  const menu = useMemo(() => columnMenu(view, schema, def.key, change), [view, schema, def.key, change]);
  // The field for new pages as a column sees it while it is open in another one: typing there redraws one column.
  const { open, close, write, send, again, forget } = typing;
  const resting = useMemo<Typing>(() => ({ at: null, text: "", waiting: [], fresh: [], open, close, write, send, again, forget }), [open, close, write, send, again, forget]);
  const out = columns.length - drawn.length;
  const count = countOf(drawn.map(({ value, notes }) => {
    const total = totals.get(columnKey(value)) ?? 0;
    return { total, left: total - notes.length };
  }));
  const board = useMemo(() => ({ get current() { return keys.el; } }), [keys]);
  return (
    <BoardContext.Provider value={shared}>
      <div ref={root} className={`kasten-kanban${inPage ? " is-in-page" : ""}`}>
        {columns.length > 0 ? (
          <RowList label={label ?? `Board of #${tag}`} keys={keys} still aria-describedby={hint} className={`kasten-kanban-board${inPage ? " ui-across-box" : ""}`} data-board="" data-keep-scroll={`board ${tag}`} onKeyDown={onKeyDown}>
            {drawn.map((column) => {
              const key = columnKey(column.value);
              const busy = typing.at === key || typing.waiting.some((line) => line.head === key);
              return <BoardColumn key={key} column={column} total={totals.get(key) ?? 0} def={def} schema={schema} look={look} typing={busy ? typing : resting} menu={menu} onNew={openField} foot={footOf(foot, column)} />;
            })}
            {out > 0 && (
              <button type="button" className="kasten-kanban-out" onClick={() => onChange(withHideEmpty(view, false))}>
                Show {out} empty {out === 1 ? "column" : "columns"}
              </button>
            )}
            {schema && tools.save && !bare && <NewColumn schema={schema} def={def} values={columns.flatMap((c) => c.value ?? [])} tools={tools} onLeave={keys.focus} />}
          </RowList>
        ) : (
          <p className="kasten-tag-empty">“{def.key}” has no options yet. Each one you add becomes a column.</p>
        )}
        {inPage && columns.length > 0 && <AcrossBar of={board} />}
        <EntriesFoot entries={entries} count={count} view={view} inPage={inPage} onChange={onChange} />
        <p id={hint} className="sr-only">
          Alt with ← or → moves the card to the column before or after, with ↑ or ↓ one place in its own.
        </p>
        <Foot keys={keys} notes={notes} properties={properties} asked={asked} takeOut={takeOut} place={inPage ? "under" : "foot"} />
        {menuAt && <PageRowMenu at={menuAt} keys={keys} asked={asked} takeOut={takeOut} onClose={() => setMenuAt(null)} />}
      </div>
    </BoardContext.Provider>
  );
}

/** The bar for picked cards. It follows the picks by itself, so that picking a card draws that card and the bar, not the board. */
function Foot({ keys, notes, properties, asked, takeOut, place }: { keys: ListKeys; notes: readonly NoteMeta[]; properties?: readonly PropDef[]; asked: PageActions; takeOut?: ViewProps["takeOut"]; place: "foot" | "under" }) {
  const picked = useListState(keys, (s) => s.picked);
  const rows = useMemo(() => (picked.size === 0 ? [] : notes.filter((n) => picked.has(n.path))), [notes, picked]);
  return <PagesBar keys={keys} rows={rows} total={notes.length} onPickAll={keys.pickAll} onClear={keys.clear} properties={properties} noun="card" asked={asked} takeOut={takeOut} place={place} />;
}
