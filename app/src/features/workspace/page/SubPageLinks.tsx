// The sub-pages at the foot of a page, put in order there: a row is dragged,
// or moved with Alt+Up and Alt+Down as in the sidebar.

import { useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from "react";

import type { NoteMeta } from "../../../lib/vault/types";
import { draggedNotes, dragNotes } from "../drag";
import { moveBeside, moveStep } from "../reorder";

/** Where a dragged row would land: beside the row at `path`. */
interface Landing {
  path: string;
  after: boolean;
}

export function SubPageLinks({ pages, children }: { pages: readonly NoteMeta[]; children: (page: NoteMeta) => ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  const [landing, setLanding] = useState<Landing | null>(null);

  const step = async (event: KeyboardEvent, at: number) => {
    const by = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
    if (!by || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const { path } = pages[at]!;
    // Beside the next row shown: a sub-page that the text links to is not in this list.
    const beside = pages[at + by];
    if (!(await (beside ? moveBeside(path, beside.path, by > 0) : moveStep(path, by)))) return;
    // A row that is put elsewhere on the page loses the focus.
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-sub-page="${CSS.escape(path)}"] button`)?.focus());
  };

  /** The one page dragged, when it is one of these. */
  const dragged = () => {
    const paths = draggedNotes();
    return paths?.length === 1 && pages.some((page) => page.path === paths[0]) ? paths[0]! : null;
  };
  const over = (event: DragEvent<HTMLElement>, path: string) => {
    const mine = dragged();
    if (!mine) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "move";
    const { top, height } = event.currentTarget.getBoundingClientRect();
    const after = event.clientY > top + height / 2;
    if (mine === path) setLanding(null);
    else if (landing?.path !== path || landing.after !== after) setLanding({ path, after });
  };
  const drop = (event: DragEvent) => {
    const mine = dragged();
    setLanding(null);
    if (!mine) return;
    event.preventDefault();
    event.stopPropagation();
    if (landing) void moveBeside(mine, landing.path, landing.after);
  };

  return (
    <div
      ref={list}
      className="kasten-footer-order"
      onDrop={drop}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setLanding(null);
      }}
    >
      {pages.map((page, at) => (
        <div
          key={page.path}
          data-sub-page={page.path}
          data-land={landing?.path === page.path ? (landing.after ? "after" : "before") : undefined}
          draggable
          onDragStart={(event) => dragNotes(event, [page.path])}
          onDragEnd={() => setLanding(null)}
          onDragOver={(event) => over(event, page.path)}
          onKeyDown={(event) => void step(event, at)}
        >
          {children(page)}
        </div>
      ))}
    </div>
  );
}
