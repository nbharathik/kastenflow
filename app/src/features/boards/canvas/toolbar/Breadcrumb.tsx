// Top left: the way here, quietly. Whiteboards, then the boards you came
// through to reach this nested one, then this board's title, which opens a
// menu to rename, copy or move it.

import { useMemo } from "react";

import { Menu } from "../../../../shell/Menu";
import { Icon } from "../../../../ui/Icon";
import { useWorkspace } from "../../../workspace/store";
import { useHiddenFromAi } from "../../../hidden-from-ai/store";
import { boardItems } from "../../board-items";
import { boardTitle, useBoards } from "../../store";
import { useBoard, useBoardState } from "../context";
import { projectOf } from "../state/making";
import { trailOf } from "../trail";

export function Breadcrumb() {
  const board = useBoard();
  const title = useBoardState((s) => s.doc.title);
  const list = useBoards((s) => s.list);
  const way = trailOf(board.path);
  const notes = useWorkspace((s) => s.notes);
  const hidden = useHiddenFromAi(board.path);
  // The row to hide it says how it stands.
  const items = useMemo(() => boardItems({ path: board.path, title, project: projectOf(board.path) }, notes, true), [board.path, title, notes, hidden]);
  return (
    <nav className="kasten-chrome kasten-crumbs" aria-label="Board breadcrumb">
      <button type="button" className="kasten-crumb is-root" onClick={() => useWorkspace.getState().go({ view: "boards" })} title="All whiteboards">
        <Icon name="board" className="size-4" />
      </button>
      {way.map((path) => (
        <span key={path} className="contents">
          <span className="kasten-crumb-sep" aria-hidden="true">
            /
          </span>
          <button type="button" className="kasten-crumb" onClick={() => board.deps.enter(path)}>
            {boardTitle(list, path)}
          </button>
        </span>
      ))}
      <span className="kasten-crumb-sep" aria-hidden="true">
        /
      </span>
      <h1 className="flex min-w-0" aria-current="page">
        <Menu label={`${title}: rename, copy or move`} align="left" wrapClass="kasten-crumb-menu" buttonClass="kasten-crumb is-current" items={items}>
          {title}
          <Icon name="chevron-down" className="size-3" />
        </Menu>
      </h1>
    </nav>
  );
}
