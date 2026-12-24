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

import { ReactFlowProvider } from "@xyflow/react";
import { useEffect, useState } from "react";

import type { VaultClient } from "../../../lib/vault/types";
import { Wait } from "../../../ui/Wait";
import { useWorkspace } from "../../workspace/store";
import { boardTitle, useBoards } from "../store";
import { Canvas } from "./Canvas";
import { BoardContext } from "./context";
import { BoardController, type BoardDeps } from "./state/controller";
import { leaseBoard } from "./state/registry";
import { entered } from "./trail";

/** What the board at `path` uses from the rest of the app. */
export function boardDeps(client: VaultClient, path: string): BoardDeps {
  const workspace = () => useWorkspace.getState();
  return {
    client,
    notes: () => workspace().notes,
    title: () => boardTitle(useBoards.getState().list, path),
    toast: (text, action) => workspace().toast(text, action),
    open: (file, how) => workspace().openPath(file, how),
    create: (draft) => workspace().create(draft, false),
    trash: async (file) => void (await workspace().trash(file)),
    enter: (child) => {
      entered(path, child);
      workspace().go({ view: "boards", path: child });
    },
  };
}

/** An open board's canvas. `embedded`: it is shown inside a page. */
export function BoardView({ board, embedded = false }: { board: BoardController; embedded?: boolean }) {
  return (
    <BoardContext.Provider value={board}>
      <ReactFlowProvider>
        <Canvas embedded={embedded} />
      </ReactFlowProvider>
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
  useEffect(() => {
    if (!client) return;
    let live = true;
    // The tab and every page that shows this board share one controller, so undo survives a remount.
    const lease = leaseBoard(path, async () => new BoardController(path, await client.board(path), boardDeps(client, path)), client);
    lease.board.then(
      (shared) => {
        if (!live) return;
        setLoaded({ client, path, board: shared, problem: null });
        void shared.refresh();
      },
      (err: unknown) => live && setLoaded({ client, path, board: null, problem: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      live = false;
      lease.release();
    };
  }, [client, path]);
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
