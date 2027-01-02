// Home's Recent: one short list of what you opened and changed last. Its
// filters stay out of sight until one is used: a Filter button, a chip for
// each one that is on, and a field for the title that "/" brings. A row's
// menu leaves it out of the list, and the filter's menu brings it back. What
// is chosen is remembered (recent-choice.ts). The keys are those of every
// list (ui/useListKeys.ts).

import "./recent.css";

import { useCallback, useDeferredValue, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";

import { formatCount } from "../../lib/format-count";
import { useShell } from "../../lib/store";
import { showOpenMenu } from "../../shell/open-menu";
import type { MenuItem } from "../../shell/menu-types";
import { IconButton } from "../../ui/Button";
import { FilterButton, FilterChips } from "../../ui/FilterChips";
import { Icon } from "../../ui/Icon";
import { RowList } from "../../ui/RowList";
import { SearchField } from "../../ui/SearchField";
import { useListField, useListKeys, type ListKeys } from "../../ui/useListKeys";
import { useBoards } from "../boards/store";
import { SeeAll } from "../dashboard/Minis";
import { useDiagrams } from "../diagrams/store";
import { usePeek } from "../peek/store";
import { useDecks } from "../slides/store";
import { titleOf } from "../workspace/names";
import { useOpenedAt } from "../workspace/opened-at";
import { usePrefs } from "../workspace/prefs";
import { useProjectLists } from "../workspace/project-actions";
import { usePlaceState } from "../workspace/place-state";
import { howFrom, useWorkspace } from "../workspace/store";
import { tagCounts } from "../workspace/tree";
import { ALL, chooseRecent, NO_PROJECT, recentChoice, TYPES, useRecentChoice, type ItemType, type RecentChoice } from "./recent-choice";
import { recentFilters } from "./recent-filters";
import { countTypes, leftOut, pick } from "./recent-items";
import { RecentRow, SkeletonRows } from "./RecentRow";

/** Rows drawn at first: as many as stand on a small laptop's screen; and how many "Show more" adds. */
const ROWS = 8;
const MORE = 12;

/** A deck or a diagram has no peek: it opens in the pane to the right. */
const peeks = (path: string) => !/\.(?:deck|drawio)$/.test(path);
function peekAt(path: string | null): void {
  if (path === null) usePeek.getState().close();
  else if (peeks(path)) usePeek.getState().open(path, "side");
  else useWorkspace.getState().openPath(path, "right");
}

/** "Leave out of Recent", for a row's menu. */
function leaveItem(path: string, title: string): MenuItem {
  const leave = (out: boolean) => {
    const others = recentChoice().out.filter((was) => was !== path);
    chooseRecent({ out: out ? [...others, path] : others });
  };
  return {
    label: "Leave out of Recent",
    icon: <Icon name="eye-off" className="size-4" />,
    onSelect: () => {
      leave(true);
      useWorkspace.getState().toast(`“${title}” is left out of Recent. Its filter brings it back`, { label: "Undo", run: () => (leave(false), true), again: () => (leave(true), true) });
    },
  };
}

export function RecentList() {
  const ready = useWorkspace((s) => s.ready);
  const notes = useWorkspace((s) => s.notes);
  const openedAt = useOpenedAt((s) => s.at);
  const boards = useBoards((s) => s.list);
  const decks = useDecks((s) => s.list);
  const diagrams = useDiagrams((s) => s.list);
  const saved = useRecentChoice();
  const layout = usePrefs((s) => s.homeLayout);
  const { active, archived } = useProjectLists();
  const [rows, setRows] = usePlaceState("recent rows", ROWS);
  const [typed, setTyped] = usePlaceState("recent words", "");
  const text = useDeferredValue(typed);
  /** The field was asked for; with words in it, it stays by itself. */
  const [asked, setAsked] = useState(0);
  const field = useRef<HTMLInputElement>(null);

  // Until the vault has answered there is nothing to say yet: rows hold their places.
  const loading = !ready && notes.length === 0;
  const titles = useMemo(() => new Map([...active, ...archived].filter((p) => p.project).map((p) => [p.project!, titleOf(p)])), [active, archived]);
  const tags = useMemo(() => tagCounts(notes), [notes]);
  // A remembered project or tag that is gone no longer narrows the list.
  const choice = useMemo((): RecentChoice => {
    const used = new Set(tags.map((t) => t.tag));
    return { ...saved, projects: saved.projects.filter((folder) => folder === NO_PROJECT || titles.has(folder)), tags: saved.tags.filter((tag) => used.has(tag)) };
  }, [saved, titles, tags]);

  const counts = useMemo(() => (loading ? null : countTypes({ notes, boards, decks, diagrams })), [loading, notes, boards, decks, diagrams]);
  const picked = useMemo(() => pick({ notes, boards, decks, diagrams, openedAt }, { ...choice, text }, rows), [notes, boards, decks, diagrams, openedAt, choice, text, rows]);
  const out = useMemo(() => leftOut({ notes, boards, decks, diagrams }, choice.out), [notes, boards, decks, diagrams, choice.out]);
  const paths = useMemo(() => picked.items.map((item) => item.path), [picked]);

  const showField = useCallback(() => setAsked((n) => n + 1), []);
  const clear = () => {
    setTyped("");
    chooseRecent(ALL);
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
        choice,
        onChoice: chooseRecent,
        counts,
        projects: active.filter((p) => p.project).map((p) => ({ folder: p.project!, title: titleOf(p) })),
        projectName: (folder) => titles.get(folder) ?? folder,
        tags,
        out,
        onField: showField,
      }),
    [choice, counts, active, titles, tags, out, showField],
  );

  const grid = layout === "grid";
  const peek = usePeek((s) => s.peek?.path ?? null);
  const titleAt = (path: string) => picked.items.find((item) => item.path === path)?.title ?? "";
  const keys = useListKeys({
    rows: paths,
    layout: grid ? "gallery" : "list",
    columns: 2,
    main: true,
    peek,
    onOpen: (path, event) => useWorkspace.getState().openPath(path, howFrom(event)),
    onPeek: peekAt,
    onMenu: (path, { x, y }) => showOpenMenu({ clientX: x, clientY: y, preventDefault: () => {} }, path, [leaveItem(path, titleAt(path))]),
    onFilter: showField,
    textOf: titleAt,
  });

  const fielded = asked > 0 || typed !== "";
  const projectTitle = (folder: string | null) => (folder ? (titles.get(folder) ?? null) : null);
  return (
    <section className="kasten-home-recent" aria-label="Recent">
      <header className="kasten-home-head">
        <h3>Recent</h3>
        <FilterChips filters={filters} onClearAll={() => chooseRecent(ALL)} />
        <span className="flex-1" />
        {fielded && <TitleField keys={keys} field={field} typed={typed} onType={setTyped} onLeave={() => setAsked(0)} />}
        <IconButton icon={grid ? "list" : "gallery"} label={grid ? "Show as rows" : "Show as a grid"} onClick={() => usePrefs.getState().set({ homeLayout: grid ? "list" : "grid" })} />
        <FilterButton filters={filters} label="Filter the recent list" />
        <SeeAll label="All notes" run={() => useWorkspace.getState().go({ view: "library" })} />
      </header>
      {loading ? (
        <SkeletonRows rows={ROWS} />
      ) : paths.length === 0 ? (
        <Nothing counts={counts} typed={text} choice={choice} onClear={clear} />
      ) : (
        <RowList label="Recent items" keys={keys} still={typed !== ""} className={grid ? "kasten-home-grid" : "kasten-home-rows"}>
          {picked.items.map((item) => (
            <RecentRow key={item.path} item={item} project={projectTitle(item.project)} two={grid} />
          ))}
        </RowList>
      )}
      {!loading && picked.total > paths.length && (
        <p className="kasten-home-foot">
          <button type="button" className="kasten-home-link" onClick={() => setRows(rows + MORE)}>
            Show more
          </button>
          <span>
            {formatCount(paths.length)} of {formatCount(picked.total)}
          </span>
          {typed.trim() !== "" && (
            <button type="button" className="kasten-home-link" onClick={() => useShell.getState().setPalette(true, typed.trim())}>
              Search everywhere
            </button>
          )}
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
function Nothing({ counts, typed, choice, onClear }: { counts: Record<ItemType, number> | null; typed: string; choice: RecentChoice; onClear(): void }) {
  const { kinds, projects, tags, mine, out } = choice;
  const words = typed.trim();
  const narrowed = words !== "" || mine || kinds.length + projects.length + tags.length > 0;
  const kind = kinds.length === 1 ? `No ${TYPES.find((t) => t.id === kinds[0])!.label.toLowerCase()}` : "Nothing";
  const place = projects.length === 0 ? "" : projects.length > 1 ? " in these projects" : projects[0] === NO_PROJECT ? " outside the projects" : " in this project";
  const none = counts !== null && Object.values(counts).every((n) => n === 0);
  const all = !narrowed && !none && out.length > 0;
  return (
    <div className="kasten-home-nothing" role="status">
      <p>{all ? "All of it is left out of this list." : !narrowed ? "Nothing here yet. What you write shows up here." : `${kind}${words ? ` called “${words}”` : ""}${place}${words ? "" : " yet"}. A filter is on.`}</p>
      {(narrowed || all) && (
        <button type="button" className="ui-btn is-sm" onClick={all ? () => chooseRecent({ out: [] }) : onClear}>
          {all ? "Show it again" : "Clear filter"}
        </button>
      )}
    </div>
  );
}
