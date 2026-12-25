// A tag database's body as a place pages can be dropped: a page dragged from
// the sidebar, the Library, search or the Inbox joins the tag (it gains it; it
// is not moved), and the label "Add tag #x" shows before it is let go. Every
// drag has a button beside it: "Add existing pages". A list of pages that is no
// tag's says with `label` what a drop does there. With `place` the pages land
// where the pointer is, which is marked meanwhile.

import "./tag-drop.css";

import { useEffect, useEffectEvent, useRef, useState, type DragEvent, type ReactNode } from "react";

import { useWorkspace } from "../workspace/store";
import { carriesNotes, droppedNotes } from "../workspace/drag";
import { noteAt } from "../workspace/tree";
import { titlesOf } from "./titles";
import { spotAt, type DropSpot, type DropView } from "./drop-place";

interface Props {
  tag: string;
  label?: string;
  /** The view that is drawn, when pages can be dropped at a place in it. */
  place?: Omit<DropView, "noteAt">;
  onDrop(paths: string[], spot?: DropSpot): void;
  className?: string;
  children: ReactNode;
}

/** `className` is kept on the element, so a style that names it still finds it. */
export function TagDropZone({ tag, label = `Add tag #${tag}`, place, onDrop, className = "", children }: Props) {
  /** What the place under the pointer is called, "" where it has no name; null while nothing is carried over. */
  const [over, setOver] = useState<string | null>(null);
  // Marked in the page itself, so that moving over it redraws nothing.
  const marked = useRef<HTMLElement | null>(null);
  const mark = (spot: DropSpot | null) => {
    if (marked.current !== (spot?.el ?? null)) marked.current?.removeAttribute("data-drop");
    marked.current = spot?.el ?? null;
    if (spot && spot.el.dataset.drop !== spot.how) spot.el.dataset.drop = spot.how;
  };
  const spotOf = (event: DragEvent) => {
    if (!place) return null;
    const { notes } = useWorkspace.getState();
    return spotAt(event.target as Element, event.clientX, event.clientY, { ...place, noteAt: (path) => noteAt(notes, path), titleOf: (id) => titlesOf(notes).get(id) ?? id });
  };
  const leave = () => {
    mark(null);
    setOver(null);
  };
  // Enter and leave fire for every child the drag crosses: count them.
  const depth = useRef(0);
  // A drag given up with Escape ends without leaving the element it is over.
  const giveUp = useEffectEvent(() => {
    depth.current = 0;
    leave();
  });
  const carried = over !== null;
  useEffect(() => {
    if (!carried) return;
    const ended = () => giveUp();
    window.addEventListener("dragend", ended, true);
    return () => window.removeEventListener("dragend", ended, true);
  }, [carried]);
  const accepts = (event: DragEvent) => carriesNotes(event);
  return (
    <div
      className={`kasten-tag-drop ${className}`.trim()}
      data-over={over !== null || undefined}
      onDragEnter={(event) => {
        if (!accepts(event)) return;
        depth.current += 1;
        setOver((was) => was ?? "");
      }}
      onDragOver={(event) => {
        if (!accepts(event)) return;
        // Adding a tag copies nothing and moves nothing: the cursor says "copy".
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        const spot = spotOf(event);
        mark(spot);
        setOver(spot?.group?.label ?? "");
      }}
      onDragLeave={(event) => {
        if (!accepts(event)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) leave();
      }}
      onDrop={(event) => {
        if (!accepts(event)) return;
        event.preventDefault();
        depth.current = 0;
        const spot = spotOf(event);
        leave();
        const paths = droppedNotes(event);
        if (paths.length === 0) return;
        if (spot) onDrop(paths, spot);
        else onDrop(paths);
      }}
    >
      {over !== null && (
        <div className="kasten-tag-drop-label" role="status">
          {over ? `${label}, ${over}` : label}
        </div>
      )}
      {children}
    </div>
  );
}
