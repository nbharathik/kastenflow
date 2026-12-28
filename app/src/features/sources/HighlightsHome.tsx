// The Highlights view: the PDFs as a shelf, then every highlight, of PDFs and
// of pages kept from the web alike, under what it was made on or the newest
// first. One row of filters; a highlight opens at its spot, becomes a card,
// goes into a page, and drags onto a board as its card. PDFs come in with
// Import, Ctrl+O or a drop.

import { useDeferredValue, useEffect, useMemo, useRef, useState, type DragEvent } from "react";

import { noteLink } from "../../lib/kasten-links";
import type { MenuEntry } from "../../shell/menu-types";
import { PointMenu } from "../../shell/PointMenu";
import { selectEntry } from "../../shell/select-entry";
import { IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { RowGroup } from "../../ui/RowGroup";
import { RowList } from "../../ui/RowList";
import { RowWindow } from "../../ui/RowWindow";
import { EmptyState } from "../../ui/States";
import { useListKeys, useListState } from "../../ui/useListKeys";
import { ViewFrame } from "../../ui/ViewFrame";
import { Wait } from "../../ui/Wait";
import { copyWords } from "../annotations/page-marks";
import { usePeek } from "../peek/store";
import { dragHighlights } from "../workspace/drag";
import { useFlags } from "../workspace/flags";
import { showInFolder } from "../workspace/page/page-file";
import { usePlaceState } from "../workspace/place-state";
import { howFrom, useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { openCompare } from "./compare/compare-state";
import { FilterBar, type Layout } from "./highlights/FilterBar";
import { draggedMark, openMark, removeMarks } from "./highlights/mark-actions";
import { markMenuItems } from "./highlights/mark-menu";
import { MarkPicks } from "./highlights/MarkPicks";
import { MarkRow, TIGHT_ROW } from "./highlights/MarkRow";
import { filterPlaces, isFiltering, newestFirst, NO_FILTERS, placesOf, type Mark, type MarkFilters, type MarkPlace } from "./highlights/marks";
import { pdfMenuItems } from "./highlights/PdfMenu";
import { Shelf } from "./highlights/Shelf";
import { pickPdfs } from "./import";
import { HighlightPop } from "./reader/HighlightPop";
import { useSources } from "./store";

import "./colors.css";
import "./highlights.css";

/** A list longer than this draws only the rows in view, each of one height (as RowWindow). */
const LONG = 80;
const groupId = (path: string) => `place:${path}`;
/** The file beside a PDF or a page that holds its highlights. */
const marksFile = (path: string) => path.replace(/\.(pdf|md)$/i, ".highlights.json");
const foldFlag = (path: string) => `fold:highlights:${path}`;

/** What a menu is for: highlights by their ids, or a PDF or page. */
type MenuFor = { marks: string[] } | { place: string };

function placeMenu(place: MarkPlace): MenuEntry[] {
  if (place.source) return pdfMenuItems(place.source);
  const { openPath, notes } = useWorkspace.getState();
  const id = noteAt(notes, place.path)?.id;
  return [
    { label: "Open", icon: <Icon name="arrow-up-right" className="size-4" />, onSelect: () => openPath(place.path) },
    { label: "Open beside", icon: <Icon name="split" className="size-4" />, onSelect: () => openPath(place.path, "right") },
    ...(id ? [{ label: "Copy link", icon: <Icon name="link" className="size-4" />, onSelect: () => copyWords(noteLink(id), "Copied the link") }] : []),
  ];
}

export function HighlightsHome() {
  const { list, highlights, problems, pages } = useSources();
  const notes = useWorkspace((s) => s.notes);
  const [filters, setFilters] = usePlaceState<MarkFilters>("filters", NO_FILTERS);
  const [layout, setLayout] = usePlaceState<Layout>("layout", "sources");
  const [read, setRead] = useState(false);
  const [menu, setMenu] = useState<{ about: MenuFor; x: number; y: number; from: boolean } | null>(null);
  const [comment, setComment] = useState<{ id: string; anchor: { left: number; top: number; width: number; height: number }; bounds: HTMLElement } | null>(null);
  const [glanced, setGlanced] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const { loadAll, loadPages } = useSources.getState();
    void Promise.all([loadAll(), loadPages()]).then(() => setRead(true));
  }, []);

  const places = useMemo(() => placesOf({ list, highlights, problems, pages }, notes), [list, highlights, problems, pages, notes]);
  // Typing stays quick in a vault of thousands: the list follows a moment later.
  const wanted = useDeferredValue(filters);
  const kept = useMemo(() => filterPlaces(places, wanted).filter((p) => p.marks.length > 0), [places, wanted]);
  const newest = useMemo(() => (layout === "newest" ? newestFirst(kept) : []), [layout, kept]);
  const byId = useMemo(() => new Map(kept.flatMap((p) => p.marks.map((m) => [m.id, m] as const))), [kept]);
  const flags = useFlags((s) => s.on);
  const rows = useMemo(
    () => (layout === "newest" ? newest.map((m) => m.id) : kept.map((p) => ({ id: groupId(p.path), items: p.marks.map((m) => m.id), folded: flags.includes(foldFlag(p.path)) }))),
    [layout, newest, kept, flags],
  );
  const total = places.reduce((n, p) => n + p.marks.length, 0);
  const filtering = isFiltering(filters);
  const broken = places.filter((p) => p.problem);
  const ready = (list !== null && pages !== null) || read;
  const peeking = usePeek((s) => s.peek !== null);

  const marksOf = (ids: readonly string[]): Mark[] => ids.flatMap((id) => byId.get(id) ?? []);
  const keys = useListKeys({
    rows,
    main: true,
    pickable: true,
    peek: peeking ? glanced : null,
    onOpen: (id, event) => {
      const m = byId.get(id);
      if (m) openMark(m, howFrom(event));
    },
    onPeek: (id) => {
      setGlanced(id);
      const m = id === null ? undefined : byId.get(id);
      if (m) openMark(m, "peek-side");
      else usePeek.getState().close();
    },
    onNew: pickPdfs,
    onFilter: () => root.current?.querySelector<HTMLInputElement>(".kasten-hls-find input")?.focus(),
    onFold: (id, folded) => useFlags.getState().toggle(foldFlag(id.slice(groupId("").length)), folded),
    onMenu: (id, { x, y }) => setMenu({ about: { marks: aboutOf(id) }, x, y, from: false }),
    actions: {
      trash: (ids) => void removeMarks(marksOf(ids)),
      all: (ids) => {
        const at = document.getElementById(keys.domId(ids[0]!))?.getBoundingClientRect();
        if (at) setMenu({ about: { marks: ids }, x: at.left + 24, y: at.bottom, from: false });
      },
    },
    textOf: (id) => byId.get(id)?.text ?? "",
  });
  const picked = useListState(keys, (s) => s.picked);
  /** A menu on a picked row is for all that are picked. */
  const aboutOf = (id: string): string[] => (keys.state.picked.has(id) ? keys.subjects() : [id]);
  const openFrom = (about: () => MenuFor, from: HTMLElement) => {
    const at = from.getBoundingClientRect();
    // The button closes the menu it opened.
    const again = menu?.from && button.current === from;
    button.current = from;
    setMenu(again ? null : { about: about(), x: at.left, y: at.bottom + 4, from: true });
  };
  const more = useRef((_id: string, _button: HTMLElement) => {});
  useEffect(() => {
    more.current = (id, from) => openFrom(() => ({ marks: aboutOf(id) }), from);
  });
  const [onMore] = useState(() => (id: string, from: HTMLElement) => more.current(id, from));

  const onDragStart = (event: DragEvent<HTMLElement>) => {
    const id = (event.target as HTMLElement).closest<HTMLElement>("[data-row]")?.dataset.row;
    const dragged = id === undefined ? [] : marksOf(aboutOf(id));
    if (dragged.length > 0) dragHighlights(event, dragged.map(draggedMark));
  };
  const onComment = (m: Mark) => {
    const row = document.getElementById(keys.domId(m.id));
    const bounds = root.current?.closest<HTMLElement>(".kasten-pane") ?? root.current;
    if (!row || !bounds) return;
    const { left, top, height } = row.getBoundingClientRect();
    setComment({ id: m.id, anchor: { left: left + 40, top, width: 240, height }, bounds });
  };
  const commented = comment && byId.get(comment.id);
  const projectTitle = (folder: string) => notes.find((n) => n.kind === "project" && n.project === folder)?.title ?? folder;
  const patch = (change: Partial<MarkFilters>) => setFilters((now) => ({ ...now, ...change }));

  const row = (id: string, tight: boolean) => {
    const m = byId.get(id);
    return m && <MarkRow mark={m} tight={tight} showTitle={layout === "newest"} onMore={onMore} />;
  };
  const windowed = (ids: readonly string[]) => (
    <RowWindow ids={ids} height={TIGHT_ROW}>
      {(id) => row(id, ids.length > LONG)}
    </RowWindow>
  );
  const menuPlace = menu && "place" in menu.about ? places.find((p) => p.path === (menu.about as { place: string }).place) : undefined;
  const menuItems = !menu ? [] : "place" in menu.about ? (menuPlace ? placeMenu(menuPlace) : []) : markMenuItems(marksOf(menu.about.marks), onComment, menu.about.marks.length === 1 ? selectEntry(keys, menu.about.marks[0]!) : undefined);
  const first = list?.[0];

  return (
    <ViewFrame
      title="Highlights"
      count={total > 0 ? total : undefined}
      actions={[
        ...(list && list.length > 1 ? [{ id: "compare", label: "Compare papers…", icon: "compose" as const, onSelect: () => openCompare({ sources: list.map((s) => s.path) }) }] : []),
        ...(places.length === 0 ? [] : [{ id: "import", label: "Import PDF…", icon: "upload" as const, text: true, onSelect: pickPdfs }]),
      ]}
    >
      <div className="kasten-hls" ref={root}>
        {!ready ? (
          <Wait label="Reading your highlights" view />
        ) : places.length === 0 ? (
          <EmptyState icon="book" title="Drop a PDF here to read and highlight it" action={{ label: "Import PDF…", run: pickPdfs }} />
        ) : (
          <>
            {list && list.length > 0 && <Shelf sources={list} matching={filtering ? new Set(kept.map((p) => p.path)) : null} />}
            {broken.map((p) => (
              <p key={p.path} className="kasten-hls-problem" title={p.problem ?? undefined} data-tip="">
                <Icon name="alert" className="size-4" />
                <span>The highlights of “{p.title}” cannot be read. Their file, {marksFile(p.path)}, is kept as it is.</span>
                <button type="button" className="ui-btn is-sm" onClick={() => void showInFolder(marksFile(p.path))}>
                  Show file
                </button>
              </p>
            ))}
            {total > 0 && <FilterBar filters={filters} onFilters={patch} places={places} projectTitle={projectTitle} layout={layout} onLayout={setLayout} keys={keys} />}
            {total === 0 ? (
              broken.length > 0 ? null : <EmptyState icon="highlight" title="Nothing highlighted yet" action={first && { label: "Start reading", run: () => useWorkspace.getState().go({ view: "highlights", path: first.path }) }} />
            ) : kept.length === 0 ? (
              <EmptyState title="No highlights match" action={{ label: "Clear filters", run: () => setFilters(NO_FILTERS) }} />
            ) : (
              <RowList label="Highlights" keys={keys} still={filters.words !== "" || wanted.words !== ""} onDragStart={onDragStart}>
                {layout === "newest"
                  ? windowed(rows as string[])
                  : kept.map((p) => (
                      <RowGroup
                        key={p.path}
                        id={groupId(p.path)}
                        name={p.title}
                        mark={<Icon name={p.kind === "pdf" ? "book" : "globe"} className="size-4" />}
                        actions={
                          <>
                            <IconButton icon="arrow-up-right" size="sm" label={`Open ${p.title}`} title="Open" onClick={(event) => useWorkspace.getState().openPath(p.path, howFrom(event))} />
                            <IconButton icon="more" size="sm" label={`More for ${p.title}`} title="More" aria-haspopup="menu" onClick={(event) => openFrom(() => ({ place: p.path }), event.currentTarget)} />
                          </>
                        }
                      >
                        {windowed(p.marks.map((m) => m.id))}
                      </RowGroup>
                    ))}
              </RowList>
            )}
            <MarkPicks marks={marksOf([...picked])} total={byId.size} keys={keys} />
          </>
        )}
        {menu && menuItems.length > 0 && <PointMenu x={menu.x} y={menu.y} label={menuPlace?.title ?? "Highlight"} items={menuItems} anchor={menu.from ? button : undefined} onClose={() => setMenu(null)} />}
        {comment && commented && (
          <HighlightPop
            target={commented.kind === "pdf" ? { kind: "pdf", source: commented.path, highlight: commented.highlight } : { kind: "page", note: commented.path, highlight: commented.highlight }}
            anchor={comment.anchor}
            bounds={comment.bounds}
            onClose={() => setComment(null)}
          />
        )}
      </div>
    </ViewFrame>
  );
}
