// Home's Recent: one short list of what you opened and changed last. Its
// filters stay out of sight until one is used: a Filter button, a chip for
// each one that is on, and a field for the title that "/" brings. What is
// chosen is remembered. The keys are those of every list (ui/useListKeys.ts).

import "./recent.css";

import { useCallback, useDeferredValue, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";

import { formatCount } from "../../lib/format-count";
import { useShell } from "../../lib/store";
import { showOpenMenu } from "../../shell/open-menu";
import { IconButton } from "../../ui/Button";
import { FilterButton, FilterChips } from "../../ui/FilterChips";
import { RowList } from "../../ui/RowList";
import { SearchField } from "../../ui/SearchField";
import { useListField, useListKeys, type ListKeys } from "../../ui/useListKeys";
import { useBoards } from "../boards/store";
import { useDiagrams } from "../diagrams/store";
import { usePeek } from "../peek/store";
import { useDecks } from "../slides/store";
import { titleOf } from "../workspace/names";
import { usePrefs } from "../workspace/prefs";
import { useProjectLists } from "../workspace/project-actions";
import { usePlaceState } from "../workspace/place-state";
import { howFrom, useWorkspace } from "../workspace/store";
import { recentFilters } from "./recent-filters";
import { countTypes, FILTERS, isFilter, NO_PROJECT, pick, type FilterId, type ItemType } from "./recent-items";
import { RecentRow, SkeletonRows } from "./RecentRow";

/** Rows drawn: as many as stand on a small laptop's screen, so the count under them is of what shows. */
const ROWS = 8;

/** A deck or a diagram has no peek: it opens in the pane to the right. */
const peeks = (path: string) => !/\.(?:deck|drawio)$/.test(path);
function peekAt(path: string | null): void {
  if (path === null) usePeek.getState().close();
  else if (peeks(path)) usePeek.getState().open(path, "side");
  else useWorkspace.getState().openPath(path, "right");
}

export function RecentList() {
  const ready = useWorkspace((s) => s.ready);
  const notes = useWorkspace((s) => s.notes);
  const opened = useWorkspace((s) => s.recent);
  const boards = useBoards((s) => s.list);
  const decks = useDecks((s) => s.list);
  const diagrams = useDiagrams((s) => s.list);
  const saved = usePrefs((s) => s.homeFilter);
  const savedProject = usePrefs((s) => s.homeProject);
  const layout = usePrefs((s) => s.homeLayout);
  const { active, archived } = useProjectLists();
  const [typed, setTyped] = usePlaceState("recent words", "");
  const text = useDeferredValue(typed);
  /** The field was asked for; with words in it, it stays by itself. */
  const [asked, setAsked] = useState(0);
  const field = useRef<HTMLInputElement>(null);

  // Until the vault has answered there is nothing to say yet: rows hold their places.
  const loading = !ready && notes.length === 0;
  const type: FilterId = isFilter(saved) ? saved : "all";
  const titles = useMemo(() => new Map([...active, ...archived].filter((p) => p.project).map((p) => [p.project!, titleOf(p)])), [active, archived]);
  // A remembered project that is gone no longer narrows the list.
  const project = savedProject !== null && (savedProject === NO_PROJECT || titles.has(savedProject)) ? savedProject : null;

  const counts = useMemo(() => (loading ? null : countTypes({ notes, boards, decks, diagrams, opened: [] })), [loading, notes, boards, decks, diagrams]);
  const picked = useMemo(() => pick({ notes, boards, decks, diagrams, opened }, { type, project, text }, ROWS), [notes, boards, decks, diagrams, opened, type, project, text]);
  const paths = useMemo(() => picked.items.map((item) => item.path), [picked]);

  const set = usePrefs.getState().set;
  const showField = useCallback(() => setAsked((n) => n + 1), []);
  const clear = () => {
    setTyped("");
    set({ homeFilter: "all", homeProject: null });
  };
  // Once it is drawn, and after the menu that asked for it gave the focus back.
  useLayoutEffect(() => {
    if (asked === 0) return;
    field.current?.focus();
    const frame = requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.select();
    });
    return () => cancelAnimationFrame(frame);
  }, [asked]);

  const filters = useMemo(
    () =>
      recentFilters({
        type,
        onType: (next) => usePrefs.getState().set({ homeFilter: next }),
        counts,
        project,
        projects: active.filter((p) => p.project).map((p) => ({ folder: p.project!, title: titleOf(p) })),
        projectName: project === null ? null : (titles.get(project) ?? null),
        onProject: (next) => usePrefs.getState().set({ homeProject: next }),
        onField: showField,
      }),
    [type, counts, project, active, titles, showField],
  );

  const grid = layout === "grid";
  const peek = usePeek((s) => s.peek?.path ?? null);
  const keys = useListKeys({
    rows: paths,
    layout: grid ? "gallery" : "list",
    columns: 2,
    main: true,
    peek,
    onOpen: (path, event) => useWorkspace.getState().openPath(path, howFrom(event)),
    onPeek: peekAt,
    onMenu: (path, { x, y }) => showOpenMenu({ clientX: x, clientY: y, preventDefault: () => {} }, path),
    onFilter: showField,
    textOf: (path) => picked.items.find((item) => item.path === path)?.title ?? "",
  });

  const fielded = asked > 0 || typed !== "";
  const projectTitle = (folder: string | null) => (folder ? (titles.get(folder) ?? null) : null);
  return (
    <section className="kasten-home-recent" aria-label="Recent">
      <header className="kasten-home-head">
        <h3>Recent</h3>
        <FilterChips filters={filters} onClearAll={() => set({ homeFilter: "all", homeProject: null })} />
        <span className="flex-1" />
        {fielded && <TitleField keys={keys} field={field} typed={typed} onType={setTyped} onLeave={() => setAsked(0)} />}
        <IconButton size="sm" className="kasten-home-quiet" icon={grid ? "list" : "gallery"} label={grid ? "Show as rows" : "Show as a grid"} onClick={() => set({ homeLayout: grid ? "list" : "grid" })} />
        <FilterButton filters={filters} label="Filter the recent list" />
      </header>
      {loading ? (
        <SkeletonRows rows={ROWS} />
      ) : paths.length === 0 ? (
        <Nothing counts={counts} typed={text} type={type} project={project} onClear={clear} />
      ) : (
        <RowList label="Recent items" keys={keys} still={typed !== ""} className={grid ? "kasten-home-grid" : "kasten-home-rows"}>
          {picked.items.map((item) => (
            <RecentRow key={item.path} item={item} project={projectTitle(item.project)} two={grid} />
          ))}
        </RowList>
      )}
      {!loading && picked.total > paths.length && (
        <p className="kasten-home-foot">
          <span>
            {formatCount(paths.length)} of {formatCount(picked.total)}
          </span>
          <button type="button" className="kasten-home-link" onClick={() => useShell.getState().setPalette(true, typed.trim())}>
            Search everywhere
          </button>
        </p>
      )}
    </section>
  );
}

/** The field for a title. It goes again when it is left empty. */
function TitleField({ keys, field, typed, onType, onLeave }: { keys: ListKeys; field: RefObject<HTMLInputElement | null>; typed: string; onType(next: string): void; onLeave(): void }) {
  const drive = useListField(keys, "grid");
  return (
    <SearchField
      field={field}
      size="sm"
      value={typed}
      onChange={onType}
      placeholder="Filter by title"
      className="kasten-home-find"
      input={{
        ...drive,
        "aria-keyshortcuts": "/",
        spellCheck: false,
        autoComplete: "off",
        onKeyDown: (event) => {
          // Words went with the first Esc; the next one leaves the field for the list.
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onLeave();
            keys.focus();
          } else drive.onKeyDown(event);
        },
        onBlur: () => typed === "" && onLeave(),
      }}
    />
  );
}

/** One line and one way on, when the list has nothing to show; it says when that is a filter's doing. */
function Nothing({ counts, typed, type, project, onClear }: { counts: Record<ItemType, number> | null; typed: string; type: FilterId; project: string | null; onClear(): void }) {
  const kind = type === "all" ? "Nothing" : `No ${FILTERS.find((f) => f.id === type)!.label.toLowerCase()}`;
  const words = typed.trim();
  const narrowed = words !== "" || type !== "all" || project !== null;
  const place = project === null ? "" : project === NO_PROJECT ? " outside the projects" : " in this project";
  const none = counts !== null && Object.values(counts).every((n) => n === 0);
  return (
    <div className="kasten-home-nothing" role="status">
      <p>{none && !narrowed ? "Nothing here yet. What you write shows up here." : words ? `${kind} called “${words}”${place}. A filter is on.` : `${kind}${place} yet. A filter is on.`}</p>
      {narrowed && (
        <button type="button" className="ui-btn is-sm" onClick={onClear}>
          Clear the filter
        </button>
      )}
    </div>
  );
}
