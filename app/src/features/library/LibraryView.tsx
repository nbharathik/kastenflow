import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";

import { freeKey, inFocusedPane, modKey, modalOpen } from "../../lib/keys";
import { Button } from "../../ui/Button";
import { FilterButton, FilterChips } from "../../ui/FilterChips";
import { startsInField } from "../../ui/place";
import { SearchField } from "../../ui/SearchField";
import { Segmented, type Choice } from "../../ui/Segmented";
import { EmptyState } from "../../ui/States";
import { ViewFrame } from "../../ui/ViewFrame";
import { savedSearch } from "../collections/from-search";
import { SaveCollectionDialog } from "../collections/SaveDialog";
import { openAnimationGallery } from "../animations/open";
import { useAgentMarked } from "../review/agent-marked";
import { iconOf, titleOf } from "../workspace/names";
import { captureCard } from "../workspace/capture-card";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { useThings } from "../workspace/things";
import { projects } from "../workspace/tree";
import { BulkBar } from "./BulkBar";
import { searchedWords, usePageJump } from "../workspace/page/jump";
import { usePlaceState } from "../workspace/place-state";
import { CardGrid, type OpenEvent } from "./CardGrid";
import { CardTable } from "./CardTable";
import { useLibraryRequests } from "./request";
import { useDayQuery, useFullText, useNoteStats, useTagColors } from "./data";
import { NO_FILTERS, buildRows, filterRows, firstDir, hasFilters, parseQuery, sortRows, tagCounts, type SortKey } from "./filters";
import { usePeekOrder } from "../peek/order";
import { groupRows, limitGroups, shownRows } from "./groups";
import { useKeyLabel } from "../shortcuts/store";
import { cards } from "./parts";
import { libraryFilters } from "./library-filters";
import { useLibraryPrefs, type Mode } from "./prefs";
import { clickAction, selectRange, toggle } from "./selection";
import { GroupControl, SortControl } from "./SortAndGroup";
import { Said } from "../../ui/Said";

export type { OpenEvent };

const ThingHits = lazy(() => import("../search/things/ThingHits").then((m) => ({ default: m.ThingHits })));
const AnimationShelf = lazy(() => import("../animations/place/AnimationShelf").then((m) => ({ default: m.AnimationShelf })));

/** The most hits on whiteboards and in diagrams under the cards. */
const THINGS = 12;

/** Cards drawn at once; "Show more" adds as many again. */
const PAGE = 200;

export interface LibraryViewProps {
  /** Opens a card. The shell can pass one that sends Shift+click to a side
   * stack; by default the card opens in place. */
  onOpen?: (path: string, event: OpenEvent) => void;
}

/** The Card Library: every note as a card or a table row, found
 * as you type, filtered, sorted and organised in bulk. */
export function LibraryView({ onOpen }: LibraryViewProps) {
  const client = useWorkspace((s) => s.client);
  const notes = useWorkspace((s) => s.notes);
  const [prefs, setPrefs] = useLibraryPrefs();
  const [query, setQuery] = usePlaceState("query", "");
  const [selected, setSelected] = usePlaceState<ReadonlySet<string>>("selected", () => new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  // "Save as collection" asks for a name over the Library.
  const [saving, setSaving] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const content = useRef<HTMLElement>(null);
  const { filters, sort, mode, group } = prefs;
  // Animations are files and not notes: they have a list of their own under the same search.
  const animations = filters.kind === "animation";
  // "This week" and the week groups start on the day Settings → Calendar says.
  const weekStart = usePrefs((s) => s.weekStart);
  // Groups folded away, by key; they keep their heading and count.
  const [folded, setFolded] = usePlaceState<ReadonlySet<string>>("folded", () => new Set());

  // Typing stays instant; the list catches up a moment later if it must.
  const typed = useDeferredValue(query);
  const { stats, reload } = useNoteStats(client, notes);
  // "updated:this-week" as days, as the person's weeks start.
  const asked = useDayQuery(typed);
  const hits = useFullText(client, asked, notes);
  // A board or a diagram is no card, so what is found on one has a list of its own, unless a filter asks for cards of some sort.
  const things = useThings(client, hasFilters(filters) ? "" : asked.trim(), THINGS);
  const tagColors = useTagColors(client);

  const rows = useMemo(() => buildRows(notes), [notes]);
  // Counts change the order only when sorting by them, and the list only
  // with the board toggles on.
  const sortStats = sort.key === "boards" || sort.key === "backlinks" ? stats : null;
  const filterStats = filters.noBoard || filters.orphans ? stats : null;
  const sorted = useMemo(() => sortRows(rows, sort, sortStats), [rows, sort, sortStats]);
  const parsed = useMemo(() => parseQuery(asked), [asked]);
  const matched = useMemo(() => filterRows(sorted, filters, { stats: filterStats, query: parsed, hits, now: Date.now(), weekStart }), [sorted, filters, filterStats, parsed, hits, weekStart]);
  // What is on show: the cards of the groups not folded, in the order drawn.
  const groups = useMemo(() => groupRows(matched, group, { sort, weekStart }, folded), [matched, group, sort, weekStart, folded]);
  const shown = useMemo(() => shownRows(groups), [groups]);
  usePeekOrder(useMemo(() => shown.map((row) => row.path), [shown]));
  const tags = useMemo(() => tagCounts(rows), [rows]);
  const places = useMemo(() => projects(notes).map((p) => ({ folder: p.project!, title: titleOf(p), icon: iconOf(p) })), [notes]);

  // Back to the first page whenever what is shown changes.
  const view = `${JSON.stringify(filters)}|${sort.key}|${sort.dir}|${group}|${typed}`;
  const [paging, setPaging] = usePlaceState("paging", { view, limit: PAGE });
  const limit = paging.view === view ? paging.limit : PAGE;
  const drawn = useMemo(() => limitGroups(groups, limit), [groups, limit]);
  const visible = useMemo(() => shownRows(drawn), [drawn]);
  // One question for the agent marks of the cards drawn (at most a page or
  // two), asked again as notes change: not one carrying every path of the vault.
  const paths = useMemo(() => visible.map((r) => r.path), [visible]);
  const marked = useAgentMarked(client, paths);
  const onFold = useCallback((key: string) => setFolded((current) => toggle(current, key)), []);

  // Only shown cards count as selected, so an action never touches a hidden one.
  const chosen = useMemo(() => shown.filter((r) => selected.has(r.path)), [shown, selected]);
  const chosenPaths = useMemo(() => new Set(chosen.map((r) => r.path)), [chosen]);

  const open = useCallback(
    (path: string, event: OpenEvent) => {
      // A page found by search opens at the first match, with the words marked.
      const find = searchedWords(typed);
      if (find.length > 0) usePageJump.setState({ jump: { path, find, at: Date.now() } });
      if (onOpen) onOpen(path, event);
      else useWorkspace.getState().openPath(path);
    },
    [onOpen, typed],
  );
  const pick = useCallback(
    (path: string, range: boolean) => {
      setSelected((current) => (range ? selectRange(current, shown.map((r) => r.path), anchor, path) : toggle(current, path)));
      setAnchor(path);
    },
    [shown, anchor],
  );
  const onCardClick = useCallback(
    (path: string, event: MouseEvent<HTMLElement>) => {
      const action = clickAction(event, chosen.length > 0);
      if (action === "open") open(path, event);
      else pick(path, action === "range");
    },
    [chosen.length, open, pick],
  );
  const onCheck = useCallback((path: string, event: MouseEvent<HTMLElement>) => pick(path, event.shiftKey && anchor !== null), [pick, anchor]);
  const selectAll = useCallback(() => setSelected(new Set(shown.map((r) => r.path))), [shown]);
  const clear = useCallback(() => {
    setSelected(new Set());
    setAnchor(null);
  }, []);
  const done = useCallback(() => {
    clear();
    reload();
  }, [clear, reload]);
  const sortBy = (key: SortKey) => setPrefs({ sort: sort.key === key ? { key, dir: sort.dir === "asc" ? "desc" : "asc" } : { key, dir: firstDir(key) } });
  const clearAll = () => {
    setQuery("");
    setPrefs({ filters: NO_FILTERS });
  };

  // Ctrl+Shift+F, tags and the palette open the Library on a query.
  useLibraryRequests((text, kind) => {
    setQuery(text);
    // A search for a tag or for everything is one for notes.
    const wanted = kind ?? (animations ? "all" : filters.kind);
    if (wanted !== filters.kind) setPrefs({ filters: { ...filters, kind: wanted } });
    search.current?.focus();
  });

  // Ctrl+F (Cmd+F) and "/" find a card instead of searching the window's text.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Only the Library in front answers: not one in another pane, nor one behind a dialog.
      if (!(modKey(event, "f") || (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && freeKey(event))) || event.defaultPrevented || modalOpen() || !inFocusedPane(search.current)) return;
      event.preventDefault();
      search.current?.focus();
      search.current?.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The search bar gets an edge once cards scroll under it.
  const [stuck, setStuck] = useState(false);
  const edge = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!edge.current) return;
    const watch = new IntersectionObserver(([entry]) => setStuck(entry ? !entry.isIntersecting : false));
    watch.observe(edge.current);
    return () => watch.disconnect();
  }, []);

  const filtering = typed.trim() !== "" || hasFilters(filters);
  // Until the full-text search answers, an empty list may not be the last word.
  const searching = typed.trim() !== "" && hits === null;

  const counted = stats !== null;
  const defs = useMemo(() => libraryFilters(filters, (patch) => setPrefs({ filters: { ...filters, ...patch } }), { projects: places, tags, counted }), [filters, setPrefs, places, tags, counted]);
  const modes = useMemo(() => <Segmented<Mode> label="Show as" value={mode} choices={MODES} iconsOnly onChange={(m) => setPrefs({ mode: m })} />, [mode, setPrefs]);

  return (
    <ViewFrame title="All notes" className="flex min-h-full flex-col" count={animations ? undefined : rows.length} middle={animations ? undefined : modes} actions={animations ? NEW_ANIMATION : undefined}>
      <div ref={edge} aria-hidden="true" className="h-px" />
      <div className={`sticky top-0 z-20 space-y-2 border-b bg-canvas pb-3 transition-[border-color] ${stuck ? "border-line" : "border-transparent"}`}>
        {/* In a narrow pane the controls go to a line of their own. */}
        <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
          <SearchField
            field={search}
            value={query}
            onChange={setQuery}
            placeholder={animations ? "Find an animation" : "Find a card"}
            keys="/"
            className="min-w-[200px] flex-1"
            input={{
              autoFocus: startsInField(),
              role: "searchbox",
              "aria-keyshortcuts": "Control+F /",
              onKeyDown: (event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  content.current?.querySelector<HTMLElement>("[data-library-item]")?.focus();
                } else if (event.key === "Enter" && visible[0]) open(visible[0].path, event);
              },
            }}
          />
          <FilterButton filters={defs} />
          {!animations && (
            <span className="ml-auto flex flex-wrap items-center gap-1">
              <GroupControl group={group} onGroup={(next) => setPrefs({ group: next })} />
              <SortControl sort={sort} onSort={(s) => setPrefs({ sort: s })} />
            </span>
          )}
        </div>
        {filtering && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <FilterChips filters={defs} onClearAll={() => setPrefs({ filters: NO_FILTERS })} />
            {!animations && matched.length > 0 && (
              <Said as="p" about="results" first className="text-12 text-muted">
                {matched.length.toLocaleString()} of {cards(rows.length)}
              </Said>
            )}
            {!animations && (
              <Button size="sm" tone="quiet" onClick={() => setSaving(true)}>
                Save as collection
              </Button>
            )}
          </div>
        )}
      </div>

      <section ref={content} aria-label="Results" className="flex-1 pb-12 pt-1">
        {animations ? (
          <Suspense fallback={null}>
            <AnimationShelf query={typed} onClear={() => setQuery("")} />
          </Suspense>
        ) : rows.length === 0 ? (
          <EmptyVault />
        ) : matched.length === 0 && (searching || things.waiting) ? (
          <p className="mt-16 text-center text-14 text-muted">Searching the full text…</p>
        ) : matched.length === 0 && things.hits.length > 0 ? null : matched.length === 0 ? (
          <NoMatch searched={typed.trim()} filters={defs.filter((f) => f.value !== null).length} onClear={clearAll} />
        ) : mode === "grid" ? (
          <CardGrid
            groups={drawn}
            grouped={group !== "none"}
            onFold={onFold}
            selected={chosenPaths}
            stats={stats}
            hits={hits}
            words={parsed.words}
            tagColors={tagColors}
            marked={marked}
            onCardClick={onCardClick}
            onCheck={onCheck}
            onPick={pick}
            onOpen={open}
            onSelectAll={selectAll}
          />
        ) : (
          <CardTable
            groups={drawn}
            grouped={group !== "none"}
            onFold={onFold}
            selected={chosenPaths}
            stats={stats}
            tagColors={tagColors}
            marked={marked}
            words={parsed.words}
            sort={sort}
            onSort={sortBy}
            onRowClick={onCardClick}
            onCheck={onCheck}
            onCheckAll={() => (visible.every((r) => chosenPaths.has(r.path)) ? clear() : selectAll())}
          />
        )}
        {!animations && things.hits.length > 0 && (
          <Suspense fallback={null}>
            <ThingHits hits={things.hits} />
          </Suspense>
        )}
        {shown.length > visible.length && (
          <div className="mt-8 flex flex-col items-center gap-2">
            <p className="text-13 text-muted">
              Showing {visible.length.toLocaleString()} of {shown.length.toLocaleString()}
            </p>
            <button
              type="button"
              onClick={() => setPaging({ view, limit: limit + PAGE })}
              className="h-9 rounded-lg border border-line bg-raised px-4 text-13 font-medium shadow-card outline-none transition-colors hover:bg-hover focus-visible:ring-2 focus-visible:ring-accent"
            >
              Show {Math.min(PAGE, shown.length - visible.length)} more
            </button>
          </div>
        )}
      </section>

      <BulkBar rows={chosen} shown={shown.length} tagColors={tagColors} onSelectAll={selectAll} onClear={clear} onDone={done} />
      {saving && <SaveCollectionDialog saved={savedSearch(typed, filters)} onClose={() => setSaving(false)} />}
    </ViewFrame>
  );
}

const NEW_ANIMATION = [{ id: "new-animation", label: "New animation", icon: "plus" as const, text: true, onSelect: () => openAnimationGallery() }];

const MODES: Choice<Mode>[] = [
  { value: "grid", label: "Grid", icon: "gallery" },
  { value: "table", label: "Table", icon: "list" },
];

function EmptyVault() {
  const keys = useKeyLabel("new-card");
  return <EmptyState icon="library" title="Every note you make shows here as a card." action={{ label: "New quick note", run: () => captureCard(), keys: keys || undefined }} />;
}

/** Nothing to show says what hides the cards: a filter may still be on from another day. */
function NoMatch({ searched, filters, onClear }: { searched: string; filters: number; onClear(): void }) {
  const on = filters === 1 ? "the filter that is on" : `the ${filters} filters that are on`;
  const title = filters === 0 ? `No card matches “${searched}”` : searched ? `No card matches “${searched}” and ${on}` : `No card matches ${on}`;
  return <EmptyState icon={filters > 0 ? "filter" : "search"} title={title} action={{ label: filters === 0 ? "Clear search" : searched ? "Clear search and filters" : filters === 1 ? "Clear filter" : "Clear filters", run: onClear }} />;
}
