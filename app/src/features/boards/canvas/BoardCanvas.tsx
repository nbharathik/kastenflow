import "@xyflow/react/dist/base.css";
import "./styles/canvas.css";
import "./styles/nodes.css";
import "./styles/items.css";
import "./styles/far.css";
import "./styles/bars.css";
import "./styles/menus.css";
import "./styles/chrome.css";
import "./styles/drawing.css";
import "./styles/present.css";
import "./styles/keys.css";

import { ReactFlowProvider } from "@xyflow/react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { useShell } from "../../../lib/store";
import { useKept } from "../../../lib/use-kept";
import type { VaultClient } from "../../../lib/vault/types";
import { Wait } from "../../../ui/Wait";
import { PEEK_TAB, usePaneId, useTabId } from "../../workspace/pane-context";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { untouched } from "../../workspace/undo";
import { boardTitle, useBoards } from "../store";
import { Canvas } from "./Canvas";
import { BoardContext } from "./context";
import { BoardController, type BoardDeps } from "./state/controller";
import { leaseBoard, type Lease } from "./state/registry";
import { latestWindowStep } from "./state/window-step";
import { entered } from "./trail";

const SectionsPanel = lazy(() => import("./SectionsPanel"));

/** What the board at `path` uses from the rest of the app. */
export function boardDeps(client: VaultClient, at: string): BoardDeps {
  let path = at;
  const workspace = () => useWorkspace.getState();
  return {
    client,
    moved: (to) => {
      path = to;
    },
    notes: () => workspace().notes,
    title: () => boardTitle(useBoards.getState().list, path),
    toast: (text, how) => workspace().toast(text, how),
    open: (file, how) => workspace().openPath(file, how),
    create: (draft) => workspace().create(draft, false),
    trash: async (file) => ((await workspace().trash(file)) === null ? null : latestWindowStep()),
    refresh: () => workspace().refresh(),
    fresh: {
      // The path alone may be another new note's by now.
      untouched: async (note) => noteAt(workspace().notes, note.meta.path)?.id === note.meta.id && (await untouched(note, client)),
      putAway: (note) => workspace().trash(note.meta.path, true),
      // It comes back without a notice: the card on the board says it.
      bringBack: async (trashed, note) => (await workspace().restore(trashed, () => {})) && noteAt(workspace().notes, note.meta.path)?.id === note.meta.id,
    },
    enter: (child) => {
      entered(path, child);
      workspace().go({ view: "boards", path: child });
    },
  };
}

/** An open board's canvas. `embedded`: it is shown inside a page. */
export function BoardView({ board, embedded = false }: { board: BoardController; embedded?: boolean }) {
  const pane = usePaneId();
  // The panel is the pane's: a board in a peek has none.
  const peeked = useTabId() === PEEK_TAB;
  const listed = useShell((s) => !embedded && !peeked && s.panels.includes(pane));
  const title = useBoards((s) => boardTitle(s.list, board.path));
  return (
    <BoardContext.Provider value={board}>
      {embedded ? (
        <ReactFlowProvider>
          <Canvas embedded />
        </ReactFlowProvider>
      ) : (
        <div className="flex h-full min-h-0">
          <div className="relative min-w-0 flex-1">
            {/* The row above shows it; as a heading it is for whoever listens. */}
            <h1 className="sr-only">{title}</h1>
            <ReactFlowProvider>
              <Canvas />
            </ReactFlowProvider>
          </div>
          {listed && (
            <Suspense fallback={null}>
              <SectionsPanel pane={pane} path={board.path} />
            </Suspense>
          )}
        </div>
      )}
    </BoardContext.Provider>
  );
}

/** A whiteboard: an infinite canvas of cards,
 * stickies, sections, links, images and nested boards, joined by edges. */
export function BoardCanvas({ path, embedded = false }: { path: string; embedded?: boolean }) {
  const client = useWorkspace((s) => s.client);
  // What was read, tagged with the board and vault it is for: when `path`
  // changes, the board and the problem of the one before are not this one's.
  const [loaded, setLoaded] = useState<{ client: VaultClient; path: string; board: BoardController | null; problem: string | null } | null>(null);
  // The tab and every page that shows this board share one controller, so undo survives a remount.
  // A hidden tab keeps its share; one that could not be read is asked for again when the tab is shown.
  const unread = useRef<Lease | null>(null);
  const lease = useKept<Lease | null>(
    () => client && leaseBoard(path, async () => new BoardController(path, await client.board(path), boardDeps(client, path)), client),
    (held) => held?.release(),
    [client, path],
    (held) => held !== null && held !== unread.current,
  );
  useEffect(() => {
    if (!client || !lease) return;
    let live = true;
    lease.board.then(
      (shared) => {
        if (!live) return;
        setLoaded({ client, path, board: shared, problem: null });
        // Also each time the tab is shown: nothing is heard of the file while it is hidden.
        void shared.refresh();
      },
      (err: unknown) => {
        unread.current = lease;
        if (live) setLoaded({ client, path, board: null, problem: err instanceof Error ? err.message : String(err) });
      },
    );
    return () => {
      live = false;
    };
  }, [client, path, lease]);
  const here = loaded && loaded.client === client && loaded.path === path ? loaded : null;
  const board = here?.board ?? null;
  const problem = here?.problem ?? null;
  if (problem) {
    return (
      <section className="mx-auto mt-24 max-w-md px-6 text-center">
        <h1 className="text-20 font-semibold">This board could not be opened</h1>
        <p className="mt-2 text-14 text-muted">{problem}</p>
      </section>
    );
  }
  if (!board) return <Wait view label="Opening the board" />;
  // Keyed by path: another board starts with its own view, selection and tools.
  return <BoardView key={board.path} board={board} embedded={embedded} />;
}
