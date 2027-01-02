// The Page tree section: the project's pages and sub-pages. The open one is
// marked, or while its row is folded away the one it lies in: opening a page
// never changes the tree. The keys are those of a tree (→ and ← open and close a page and go
// in and out of it), Alt+↑ and Alt+↓ put a sub-page in order, and so does
// dragging: onto a page's middle it goes inside, at the edge of a page beside
// it, before or after it.

import { memo, useLayoutEffect, useMemo, useState, type CSSProperties, type DragEvent, type KeyboardEvent } from "react";

import { droppedAt } from "../../../lib/drop";
import type { NoteMeta } from "../../../lib/vault/types";
import { homeItem, linkItem, openEntries } from "../../../shell/open-menu";
import { PointMenu } from "../../../shell/PointMenu";
import { IconButton } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { tipIfCut, useRowState } from "../../../ui/Row";
import { RowList, useRowList } from "../../../ui/RowList";
import { useListKeys } from "../../../ui/useListKeys";
import { DashCard, DashEmpty, MoreToggle } from "../../dashboard/DashCard";
import { draggedNotes, dragNotes } from "../../workspace/drag";
import { iconOf, titleOf } from "../../workspace/names";
import { ADD_PAGE } from "../../workspace/page/add-page";
import { putInside } from "../../workspace/placing";
import { moveBeside, moveStep } from "../../workspace/reorder";
import { howFrom, useWorkspace } from "../../workspace/store";
import { ancestors, holderOf, isWithin, noteAt } from "../../workspace/tree";
import { newPage } from "../home-actions";
import { togglePin } from "./actions";
import { pinsOf } from "./choice";
import { linesOf, type TreeLine } from "./data";
import { useOpenPage } from "./open-page";
import { comeBackAt, comesBack, setTreeOpen, useTreeOpen } from "./tree-state";

/** The lines drawn before "Show all": a big project's tree does not slow the page beside it. */
const SHOWN = 80;

type Side = "before" | "after" | "into";
interface Drop {
  id: string;
  side: Side;
}

/** Where a page dragged over the row of `target` would go, or null when it can't go there. */
export function dropAt(notes: readonly NoteMeta[], path: string, target: NoteMeta, share: number): Side | null {
  const note = noteAt(notes, path);
  if (!note || (note.kind !== "page" && note.kind !== "project") || path === target.path || isWithin(notes, target.path, note)) return null;
  const holder = holderOf(notes, note);
  if (holder && holder.path === holderOf(notes, target)?.path) {
    if (share < 0.3) return "before";
    if (share > 0.7) return "after";
  }
  return holder?.path === target.path ? null : "into";
}

export function PageTree({ project, folder }: { project: NoteMeta; folder: string }) {
  const notes = useWorkspace((s) => s.notes);
  const opened = useTreeOpen((s) => s.open);
  const path = useOpenPage();
  const [all, setAll] = useState(false);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  // Every page's lines at first, so that what is folded can be counted.
  const lines = useMemo(() => linesOf(notes, project, (p) => opened.has(p)), [notes, project, opened]);
  const shown = useMemo(() => (all ? lines : lines.slice(0, SHOWN)), [lines, all]);
  const byId = useMemo(() => new Map(shown.map((line) => [line.id, line])), [shown]);
  const rows = useMemo(() => shown.map((line) => line.id), [shown]);
  const pins = useMemo(() => new Set(pinsOf(project.props)), [project.props]);

  const marked = useMemo(() => {
    const note = path === null ? undefined : noteAt(notes, path);
    return note && [note, ...ancestors(notes, note).reverse()].find((n) => byId.has(n.path))?.path;
  }, [notes, path, byId]);

  const keys = useListKeys({
    rows,
    onOpen: (id, event) => {
      if ("key" in event) comeBackAt(id);
      useWorkspace.getState().openPath(id, howFrom(event));
    },
    onSide: (id, right) => {
      const line = byId.get(id);
      if (!line) return null;
      if (right && !line.open) {
        if (line.inside > 0) setTreeOpen([id], true);
        return null;
      }
      if (right) return shown[shown.indexOf(line) + 1]?.id ?? null;
      if (!line.open) return line.parent;
      setTreeOpen([id], false);
      return null;
    },
    onNew: () => newPage(folder),
    onMenu: (id, at) => setMenu({ id, ...at }),
    textOf: (id) => (byId.has(id) ? titleOf(byId.get(id)!.note) : ""),
  });
  // Drawn anew for the page the keys opened: they go on where they were.
  useLayoutEffect(() => {
    if (path !== null && comesBack(path)) keys.goTo(path);
  }, [keys, path]);

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key] as -1 | 1 | undefined;
    const { current } = keys.state;
    if (!event.altKey || !step || current === null) return;
    event.preventDefault();
    void moveStep(current, step);
  };
  const lineOf = (event: { target: EventTarget }) => byId.get((event.target as HTMLElement).closest<HTMLElement>("[data-row]")?.dataset.row ?? "");
  /** The drop the pointer is over. Only a page dragged from this window: another's is not known before it is dropped. */
  const over = (event: DragEvent): Drop | null => {
    const line = lineOf(event);
    const dragged = draggedNotes();
    if (!line || dragged?.length !== 1) return null;
    const box = (event.target as HTMLElement).closest("[data-row]")!.getBoundingClientRect();
    const side = dropAt(notes, dragged[0]!, line.note, (event.clientY - box.top) / Math.max(1, box.height));
    return side && { id: line.id, side };
  };
  const onDrop = (event: DragEvent) => {
    const to = over(event);
    const path = draggedNotes()?.[0];
    setDrop(null);
    if (!to || !path) return;
    event.preventDefault();
    event.stopPropagation();
    // It slides to its place from where it was let go.
    const row = (event.target as HTMLElement).closest("[data-row]")!;
    droppedAt(path, { y: event.clientY - row.getBoundingClientRect().height / 2 });
    if (to.side === "into") void putInside(path, to.id).then(() => setTreeOpen([to.id], true));
    else void moveBeside(path, to.id, to.side === "after");
  };

  const of = menu && byId.get(menu.id);
  const pinned = (note: NoteMeta) => pins.has(note.id ?? note.path) || pins.has(note.path);
  return (
    <DashCard title="Page tree" icon="layers" actions={<IconButton icon="plus" label="New page in this project" size="sm" onClick={() => newPage(folder)} />}>
      {lines.length === 0 ? (
        <DashEmpty>No pages yet. The + makes one in this project.</DashEmpty>
      ) : (
        <RowList
          label="Pages of the project"
          keys={keys}
          as="tree"
          size="nav"
          onKeyDown={onKeyDown}
          onClick={(event) => {
            const line = lineOf(event);
            const what = (event.target as HTMLElement).closest<HTMLElement>("[data-do]")?.dataset.do;
            if (!line || !what) return;
            if (what === "fold") setTreeOpen([line.id], !line.open);
            else void togglePin(project, line.note);
          }}
          onDragStart={(event) => {
            const line = lineOf(event);
            if (line) dragNotes(event, [line.id]);
          }}
          onDragOver={(event) => {
            const to = over(event);
            if (to) event.preventDefault();
            if (to?.id !== drop?.id || to?.side !== drop?.side) setDrop(to);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDrop(null);
          }}
          onDragEnd={() => setDrop(null)}
          onDrop={onDrop}
        >
          {shown.map((line) => (
            <TreeRow key={line.id} note={line.note} depth={line.depth} inside={line.inside} open={line.open} marked={line.id !== marked ? undefined : line.id === path ? "page" : "location"} pinned={pinned(line.note)} drop={drop?.id === line.id ? drop.side : undefined} />
          ))}
        </RowList>
      )}
      <MoreToggle total={lines.length} shown={SHOWN} open={all} onToggle={() => setAll((a) => !a)} />
      {menu && of && (
        <PointMenu
          x={menu.x}
          y={menu.y}
          label={`More for ${titleOf(of.note)}`}
          items={[
            ...openEntries(of.id),
            "divider",
            { label: pinned(of.note) ? "Unpin" : "Pin to this overview", icon: <Icon name={pinned(of.note) ? "pin-off" : "pin"} className="size-4" />, onSelect: () => void togglePin(project, of.note) },
            { label: ADD_PAGE, icon: <Icon name="page-plus" className="size-4" />, onSelect: () => useWorkspace.getState().newPage({ parent: of.id }) },
            ...linkItem(of.id),
            ...homeItem(of.id),
          ]}
          onClose={() => setMenu(null)}
        />
      )}
    </DashCard>
  );
}

interface TreeRowProps extends Pick<TreeLine, "note" | "depth" | "inside" | "open"> {
  /** It is the open page, or that lies in it. */
  marked?: "page" | "location";
  pinned: boolean;
  drop?: Side;
}

/** One page. It has no handlers of its own: the tree hears its clicks, keys and drags. */
const TreeRow = memo(function TreeRow({ note, depth, inside, open, marked, pinned, drop }: TreeRowProps) {
  const { current } = useRowState(note.path);
  const keys = useRowList()?.keys;
  const title = titleOf(note);
  return (
    <div
      id={keys?.domId(note.path)}
      role="treeitem"
      aria-label={title}
      aria-level={depth + 1}
      aria-expanded={inside > 0 ? open : undefined}
      aria-current={marked}
      aria-selected={current}
      data-row={note.path}
      data-flip={note.path}
      data-current={current ? "" : undefined}
      data-open={marked ? "" : undefined}
      data-drop={drop}
      draggable
      className="ui-row kasten-projpanel-page"
      style={{ "--indent": `${Math.min(depth, 8) * 12}px` } as CSSProperties}
      onPointerEnter={tipIfCut}
    >
      {inside > 0 ? (
        <button type="button" tabIndex={-1} data-do="fold" className="kasten-projpanel-fold" aria-label={`${open ? "Close" : "Open"} ${title}`}>
          <Icon name="chevron" className="size-3.5" />
        </button>
      ) : (
        <span className="kasten-projpanel-fold" aria-hidden="true" />
      )}
      <span className="ui-row-mark" aria-hidden="true">
        <IconOrEmoji icon={iconOf(note)} />
      </span>
      <span className="ui-row-title" data-cuts="">
        {title}
      </span>
      <span className="ui-row-actions">
        <button type="button" data-do="pin" className="ui-icon-btn is-sm" aria-label={`${pinned ? "Unpin" : "Pin"} ${title}`} title={pinned ? "Unpin" : "Pin to this overview"}>
          <Icon name={pinned ? "pin-off" : "pin"} className="size-3.5" />
        </button>
      </span>
    </div>
  );
});
