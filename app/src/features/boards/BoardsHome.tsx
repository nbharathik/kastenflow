import { memo, useEffect, useMemo, useState } from "react";

import { relativeTime } from "../../lib/dates";
import type { BoardInfo, NoteMeta } from "../../lib/vault/types";
import { Icon } from "../../ui/Icon";
import { Menu, type MenuEntry } from "../../shell/Menu";
import { openItems } from "../../shell/open-menu";
import { PointMenu } from "../../shell/PointMenu";
import { SearchField } from "../../ui/SearchField";
import { EmptyState } from "../../ui/States";
import { ViewFrame } from "../../ui/ViewFrame";
import { HIDDEN_LABEL, HiddenMark } from "../hidden-from-ai/HiddenMark";
import { useHiddenFromAi } from "../hidden-from-ai/store";
import { dragNotes } from "../workspace/drag";
import { usePlaceState } from "../workspace/place-state";
import { usePrefs } from "../workspace/prefs";
import { howFrom, useWorkspace } from "../workspace/store";
import { BoardThumb } from "./BoardThumb";
import { boardItems } from "./board-items";
import { NewBoard } from "./NewBoard";
import { usePreview } from "./previews";
import { projectTitle, useBoards } from "./store";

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
  const start = () => useBoards.setState({ creating: true, draftProject: null });

  return (
    <ViewFrame title="Whiteboards" className="pb-24" count={list.length || undefined} actions={[{ id: "new", label: "New whiteboard", icon: "plus", text: true, onSelect: start }]}>
      {list.length > 0 && <SearchField value={query} onChange={setQuery} placeholder="Find a whiteboard" className="w-60" />}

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
        <EmptyState icon="board" title="No whiteboards yet" text="A whiteboard is an open space for your cards: drag notes onto it, group them into sections and draw connections between ideas. One card can sit on many boards." action={{ label: "Make your first whiteboard", run: start }} />
      )}

      {words && shown.length === 0 && <p className="mt-10 text-center text-14 text-muted">No whiteboard is called “{query.trim()}”.</p>}

      {sections.map((group) => (
        <section key={group.key} aria-label={group.title} className="mt-6">
          <h2 className="mb-3 flex items-center gap-2 text-12 font-medium text-muted">
            {group.title}
            <span className="rounded bg-well px-1.5 text-11 font-medium normal-case tracking-normal text-muted">{group.boards.length}</span>
          </h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(228px,1fr))] gap-4">
            {group.boards.map((board) => (
              <BoardTile key={board.path} info={board} />
            ))}
          </div>
        </section>
      ))}
    </ViewFrame>
  );
}

const BoardTile = memo(function BoardTile({ info }: { info: BoardInfo }) {
  const board = usePreview(info);
  const favourite = usePrefs((s) => s.favourites.includes(info.path));
  const hidden = useHiddenFromAi(info.path);
  const notes = useWorkspace((s) => s.notes);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const items = useMemo<MenuEntry[]>(() => [...openItems(info.path), "divider", ...boardItems(info, notes)], [info, notes, hidden]);
  const { openPath } = useWorkspace.getState();
  const things = info.nodes === 1 ? "1 thing" : `${info.nodes} things`;
  return (
    <div
      draggable
      onDragStart={(e) => dragNotes(e, [info.path])}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu({ x: e.clientX, y: e.clientY });
      }}
      className="group relative overflow-hidden rounded-xl border border-line bg-canvas shadow-card transition ease-standard hover:border-line-hover hover:shadow-hover motion-reduce:transition-none"
    >
      <button type="button" aria-label={`Open ${info.title}`} aria-description={hidden ? HIDDEN_LABEL : undefined} onClick={(e) => openPath(info.path, howFrom(e))} onAuxClick={(e) => e.button === 1 && openPath(info.path, "tab")} className="block w-full text-left outline-none focus-visible:ring-2 focus-visible:ring-accent/60">
        <div className="h-[136px] border-b border-line bg-panel/70 p-3 [background-image:radial-gradient(var(--color-line)_1px,transparent_1px)] [background-size:14px_14px]">
          <BoardThumb board={board} />
        </div>
        <div className="px-3.5 pb-3 pt-2.5">
          <div className="flex items-center gap-1.5 text-14 font-semibold">
            <span className="truncate">{info.title}</span>
            <HiddenMark path={info.path} />
          </div>
          <div className="mt-0.5 text-12 text-muted">
            {things} · {relativeTime(info.modified)}
          </div>
        </div>
      </button>
      <div className="absolute right-2 top-2 flex items-center gap-0.5 rounded-lg bg-canvas p-0.5 opacity-0 shadow-card transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 data-[on=true]:opacity-100" data-on={favourite}>
        <button
          type="button"
          aria-label={favourite ? `Remove ${info.title} from Favourites` : `Add ${info.title} to Favourites`}
          title={favourite ? "Remove from Favourites" : "Add to Favourites"}
          onClick={() => usePrefs.getState().toggleFavourite(info.path)}
          className={`grid size-6 place-items-center rounded-md hover:bg-hover ${favourite ? "text-favourite" : "text-muted"}`}
        >
          <Icon name="star" className={`size-4 ${favourite ? "fill-current" : ""}`} />
        </button>
        <Menu
          label={`More for ${info.title}`}
          buttonClass="grid size-6 place-items-center rounded-md text-muted hover:bg-hover hover:text-ink"
          items={items}
        >
          <Icon name="more" className="size-4" />
        </Menu>
      </div>
      {menu && <PointMenu {...menu} label={info.title} items={items} onClose={() => setMenu(null)} />}
    </div>
  );
});
