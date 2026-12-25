import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { relativeTime } from "../../lib/dates";
import { useWidth } from "../../lib/use-width";
import type { BoardInfo, NoteMeta } from "../../lib/vault/types";
import { openItems } from "../../shell/open-menu";
import { PointMenu } from "../../shell/PointMenu";
import { IconButton } from "../../ui/Button";
import { useRowState } from "../../ui/Row";
import { RowList, useRowList } from "../../ui/RowList";
import { SearchField } from "../../ui/SearchField";
import { EmptyState } from "../../ui/States";
import { useListField, useListKeys, type ListGroup } from "../../ui/useListKeys";
import { ViewFrame } from "../../ui/ViewFrame";
import { HiddenMark } from "../hidden-from-ai/HiddenMark";
import { usePeek } from "../peek/store";
import { dragNotes } from "../workspace/drag";
import { usePlaceState } from "../workspace/place-state";
import { usePrefs } from "../workspace/prefs";
import { howFrom, useWorkspace } from "../workspace/store";
import { BoardThumb } from "./BoardThumb";
import { boardItems } from "./board-items";
import { NewBoard } from "./NewBoard";
import { usePreview } from "./previews";
import { projectTitle, useBoards } from "./store";
import "./home.css";

interface Group {
  key: string;
  title: string;
  boards: BoardInfo[];
}

/** Boards by project (projects by title, loose boards last), newest first. */
function groups(boards: readonly BoardInfo[], notes: readonly NoteMeta[]): Group[] {
  const byKey = new Map<string, Group>();
  for (const board of boards) {
    const key = board.project ?? "";
    let group = byKey.get(key);
    if (!group) byKey.set(key, (group = { key, title: key ? projectTitle(notes, key) : "Not in a project", boards: [] }));
    group.boards.push(board);
  }
  for (const group of byKey.values()) group.boards.sort((a, b) => b.modified - a.modified || a.title.localeCompare(b.title));
  return [...byKey.values()].sort((a, b) => (a.key === "") !== (b.key === "") ? (a.key === "" ? 1 : -1) : a.title.localeCompare(b.title));
}

/** The tiles' least width and the gap between them: how many stand side by side is worked out from these, for the arrow keys. */
const TILE = 228;
const GAP = 16;

const start = () => useBoards.setState({ creating: true, draftProject: null });

/** The Whiteboards view: every board as a card with
 * a sketch of what is on it, by project, and a way to start a new one. */
export function BoardsHome() {
  const list = useBoards((s) => s.list);
  const loaded = useBoards((s) => s.loaded);
  const creating = useBoards((s) => s.creating);
  const draftProject = useBoards((s) => s.draftProject);
  const notes = useWorkspace((s) => s.notes);
  const [query, setQuery] = usePlaceState("query", "");
  // A project's home can ask for its boards only; the view takes that once, then clears it.
  const [only, setOnly] = usePlaceState("only project", () => useBoards.getState().onlyProject);
  useEffect(() => void useBoards.getState().load(), []);
  useEffect(() => void useBoards.setState({ onlyProject: null }), []);

  const words = query.trim().toLowerCase();
  const shown = useMemo(() => list.filter((b) => (!only || b.project === only) && (!words || b.title.toLowerCase().includes(words))), [list, words, only]);
  const sections = useMemo(() => groups(shown, notes), [shown, notes]);
  const rows = useMemo<ListGroup[]>(() => sections.map((group) => ({ id: `project:${group.key}`, items: group.boards.map((b) => b.path) })), [sections]);
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const columns = Math.max(1, Math.floor((useWidth(box) + GAP) / (TILE + GAP)));
  const [menu, setMenu] = useState<{ path: string; x: number; y: number } | null>(null);
  const onMenu = useCallback((path: string, at: { x: number; y: number }) => setMenu({ path, ...at }), []);
  const beside = usePeek((s) => s.peek?.path ?? null);
  const peek = shown.some((b) => b.path === beside) ? beside : null;
  const keys = useListKeys({
    rows,
    layout: "gallery",
    columns,
    main: true,
    peek,
    onOpen: (path, event) => useWorkspace.getState().openPath(path, howFrom(event)),
    onPeek: (path) => (path ? usePeek.getState().open(path, "side") : usePeek.getState().close()),
    onNew: start,
    onFilter: () => field.current?.focus(),
    onMenu,
    textOf: (path) => list.find((b) => b.path === path)?.title ?? "",
    actions: { trash: ([path]) => path && void useWorkspace.getState().trash(path) },
  });
  const typing = useListField(keys, "grid");
  const asked = menu && list.find((b) => b.path === menu.path);

  return (
    <ViewFrame title="Whiteboards" className="pb-24" count={list.length || undefined} actions={[{ id: "new", label: "New whiteboard", icon: "plus", text: true, onSelect: start }]}>
      {list.length > 0 && <SearchField value={query} onChange={setQuery} placeholder="Find a whiteboard" keys="/" field={field} input={typing} className="w-60" />}

      {only && (
        <p className="mt-4 flex flex-wrap items-center gap-2 text-13 text-muted">
          <span>Only the boards of {projectTitle(notes, only)}.</span>
          <button type="button" onClick={() => setOnly(null)} className="rounded px-1.5 py-0.5 text-accent hover:bg-hover">
            Show every project
          </button>
        </p>
      )}

      {creating && <NewBoard key={draftProject ?? ""} />}

      {loaded && list.length === 0 && !creating && (
        <EmptyState icon="board" title="No whiteboards yet. A whiteboard is an open space to lay out notes and connect them." action={{ label: "Make your first whiteboard", run: start }} />
      )}

      {words && shown.length === 0 && <p className="mt-10 text-center text-14 text-muted">No whiteboard is called “{query.trim()}”.</p>}

      <div ref={box}>
        {sections.length > 0 && (
          <RowList label="Whiteboards" keys={keys} className="kasten-boards">
            {sections.map((group) => (
              <div key={group.key} role="rowgroup" aria-label={group.title} className="mt-6">
                <h2 className="mb-3 flex items-center gap-2 text-12 font-medium text-muted">
                  {group.title}
                  <span className="rounded bg-well px-1.5 text-11 font-medium normal-case tracking-normal text-muted">{group.boards.length}</span>
                </h2>
                <div role="presentation" className="grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: GAP }}>
                  {group.boards.map((board) => (
                    <BoardTile key={board.path} info={board} onMenu={onMenu} />
                  ))}
                </div>
              </div>
            ))}
          </RowList>
        )}
      </div>
      {menu && asked && <PointMenu x={menu.x} y={menu.y} label={asked.title} items={[...openItems(asked.path), "divider", ...boardItems(asked, notes)]} onClose={() => setMenu(null)} />}
    </ViewFrame>
  );
}

/** One board of the list. The clicks, the keys and the menu are the list's (RowList). */
const BoardTile = memo(function BoardTile({ info, onMenu }: { info: BoardInfo; onMenu(path: string, at: { x: number; y: number }): void }) {
  const keys = useRowList()?.keys;
  const { current } = useRowState(info.path);
  const board = usePreview(info);
  const favourite = usePrefs((s) => s.favourites.includes(info.path));
  const things = info.nodes === 1 ? "1 thing" : `${info.nodes} things`;
  return (
    <div
      id={keys?.domId(info.path)}
      role="row"
      data-row={info.path}
      data-current={current ? "" : undefined}
      aria-rowindex={(keys?.drawn.at.get(info.path) ?? 0) + 1}
      draggable
      onDragStart={(e) => dragNotes(e, [info.path])}
      className="kasten-board-tile group relative rounded-xl border border-line bg-canvas shadow-card transition ease-standard hover:border-line-hover hover:shadow-hover motion-reduce:transition-none"
    >
      <div role="gridcell" className="h-[136px] rounded-t-xl border-b border-line bg-panel/70 p-3 [background-image:radial-gradient(var(--color-line)_1px,transparent_1px)] [background-size:14px_14px]">
        {/* The name of the tile starts with the board's own, not with "Empty board". */}
        <div aria-hidden="true" className="h-full">
          <BoardThumb board={board} />
        </div>
      </div>
      <div role="gridcell" className="px-3.5 pb-3 pt-2.5">
        <div className="flex items-center gap-1.5 text-14 font-semibold">
          <span className="truncate" title={info.title}>
            {info.title}
          </span>
          <HiddenMark path={info.path} />
        </div>
        <div className="mt-0.5 text-12 text-muted">
          {things} · {relativeTime(info.modified)}
        </div>
      </div>
      <div role="gridcell" className="kasten-board-tile-actions absolute right-2 top-2 flex items-center gap-0.5 rounded-lg bg-canvas p-0.5 shadow-card" data-on={favourite || undefined}>
        <IconButton
          icon="star"
          size="sm"
          label={favourite ? `Remove ${info.title} from Favourites` : `Add ${info.title} to Favourites`}
          iconClass={favourite ? "size-4 fill-current text-favourite" : undefined}
          onClick={() => usePrefs.getState().toggleFavourite(info.path)}
        />
        <IconButton
          icon="more"
          size="sm"
          label={`More for ${info.title}`}
          aria-haspopup="menu"
          onClick={(event) => {
            const at = event.currentTarget.getBoundingClientRect();
            onMenu(info.path, { x: at.left, y: at.bottom + 4 });
          }}
        />
      </div>
    </div>
  );
});
