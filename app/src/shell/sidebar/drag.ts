// Dragging in the sidebar's tree. What is dragged lifts off as a small copy
// of its row and stays behind faint; one line shows where it would land, or
// the row or section it would go into lights up; a closed row opens after a
// short rest of the pointer; the list scrolls at its edges; Escape lets go.
//
// What shows while dragging is written on the page itself, not drawn by
// React: the pointer sends a move for every few pixels, and no row changes.

import type { DragEvent } from "react";

import { carriesNotes, draggedNotes, dragNotes, droppedNotes } from "../../features/workspace/drag";
import { titleOf } from "../../features/workspace/names";
import { makeRoom } from "../../features/workspace/as-project";
import { backToPage, nestable, putInside } from "../../features/workspace/placing";
import { arrangement, moveInto, putAtTop } from "../../features/workspace/project-actions";
import { placeMany, putBeside } from "../../features/workspace/put-beside";
import { moveBeside } from "../../features/workspace/reorder";
import { useWorkspace } from "../../features/workspace/store";
import { noteAt, topmost } from "../../features/workspace/tree";
import { droppedAt } from "../../lib/drop";
import { nudge, scrollerOf } from "../../ui/pointer-drag";
import { landing, type Landing } from "./landing";
import type { SideRow, SideSection } from "./rows";
import { setOpen } from "./tree-state";

/** A closed row opens after the pointer rested on it this long. */
const REST_MS = 550;

/** What the drag needs to know of the tree, read as it goes. */
export interface DragTree {
  sections(): readonly SideSection[];
  /** The picked pages, in the order shown. */
  picked(): readonly string[];
  unfold(section: SideSection): void;
}

/** Puts pages and projects where they were let go. */
async function land(at: Landing, paths: readonly string[]): Promise<void> {
  const ws = useWorkspace.getState();
  if (at.kind === "refuse") return ws.toast(at.why);
  if (at.kind === "top") return putAtTop(paths[0]!, at.others, at.to);
  if (at.kind === "move") return void (await moveInto(paths, at.project, at.unnest));
  if (at.kind === "into") {
    const into = noteAt(ws.notes, at.path);
    if (!into) return;
    // A sub-page dragged along with its page stays in it.
    const going = nestable(ws.notes, topmost(ws.notes, paths.flatMap((path) => noteAt(ws.notes, path) ?? [])).map((n) => n.path), into);
    if (going.length === 1) return void (await putInside(going[0]!.path, into.path));
    if (going.length === 0) return;
    const room = await makeRoom(into.path);
    const moved = new Map(room?.moves);
    const now = (path: string) => moved.get(path) ?? path;
    await placeMany(going.map((n) => ({ kind: "set_parent", path: now(n.path), parent: now(into.path) })), `into “${titleOf(into)}”`, () => backToPage(room));
    return;
  }
  const { target, after, holder } = at;
  if (holder === null) await moveBeside(paths[0]!, target, after);
  else await putBeside(paths[0]!, target, after, holder);
}

/** A copy of the row for the pointer to carry, as wide as its words, with how many go along. */
function dragImage(event: DragEvent, row: HTMLElement, count: number): void {
  if (!event.dataTransfer.setDragImage) return;
  const image = document.createElement("div");
  image.className = "side-drag";
  for (const part of row.querySelectorAll(".side-icon, .side-title")) image.append(part.cloneNode(true));
  if (count > 1) {
    const many = document.createElement("span");
    many.className = "side-drag-count";
    many.textContent = String(count);
    image.append(many);
  }
  document.body.append(image);
  event.dataTransfer.setDragImage(image, 14, 16);
  // The browser has taken its picture by the next task.
  setTimeout(() => image.remove(), 0);
}

export class TreeDrag {
  private root: HTMLElement | null = null;
  private line: HTMLElement | null = null;
  private lit: Element[] = [];
  private rest: { id: string; timer: ReturnType<typeof setTimeout> } | null = null;
  private frame = 0;
  private y = 0;
  /** The row the drag began on, and how far down it the pointer holds it. A Studio keeps to its section. */
  private held: { id: string; grab: number; studio: boolean } | null = null;

  constructor(private readonly tree: DragTree) {}

  /** The tree's element and its line, as they are drawn and taken away. */
  readonly on = (root: HTMLElement | null, line: HTMLElement | null): void => {
    this.root = root;
    this.line = line;
  };

  private find(target: EventTarget): { section: SideSection; row: SideRow | null; el: HTMLElement } | null {
    if (!(target instanceof Element)) return null;
    const box = target.closest<HTMLElement>("[data-section]");
    const section = this.tree.sections().find((s) => s.id === box?.dataset.section);
    if (!box || !section) return null;
    const el = target.closest<HTMLElement>("[data-row]");
    return { section, row: section.rows.find((r) => r.id === el?.dataset.row) ?? null, el: el ?? box };
  }

  start = (event: DragEvent): void => {
    const at = this.find(event.target);
    const row = at?.row;
    if (!row?.path || (row.kind !== "note" && row.kind !== "file")) return event.preventDefault();
    const picked = this.tree.picked();
    const paths = picked.includes(row.path) ? picked : [row.path];
    dragNotes(event, paths);
    this.held = { id: row.id, grab: event.clientY - at!.el.getBoundingClientRect().top, studio: row.section === "Studios" && row.depth === 0 };
    dragImage(event, at!.el, paths.length);
    // A row scrolled out of what is drawn never hears that its drag ended; the pointer's first move after one says so too.
    window.addEventListener("pointermove", this.end, { once: true });
    const gone = new Set(paths);
    // A frame later, or the picture the browser takes would be faint as well.
    requestAnimationFrame(() => {
      if (!draggedNotes()) return;
      for (const el of this.root?.querySelectorAll<HTMLElement>("[data-row-path]") ?? []) if (gone.has(el.dataset.rowPath!)) el.dataset.dragging = "";
    });
  };

  private landing(event: DragEvent, paths: readonly string[] | null): Landing | null {
    const at = this.find(event.target);
    if (!at || !carriesNotes(event) || (this.held?.studio && at.section.id !== "Studios")) return null;
    const box = at.el.getBoundingClientRect();
    const fraction = box.height > 0 ? (event.clientY - box.top) / box.height : 0.5;
    return landing(useWorkspace.getState().notes, at.section, at.row, fraction, paths, arrangement().pinnedProjects);
  }

  over = (event: DragEvent): void => {
    if (!carriesNotes(event)) return;
    this.y = event.clientY;
    if (!this.frame) this.scroll();
    this.rested(event);
    const at = this.landing(event, draggedNotes());
    this.show(at);
    if (!at) return;
    event.preventDefault();
    // Also where it is refused: the drop then says why.
    event.dataTransfer.dropEffect = "move";
  };

  drop = (event: DragEvent): void => {
    const paths = droppedNotes(event);
    const at = this.landing(event, paths);
    const { held } = this;
    this.end();
    if (!at) return;
    event.preventDefault();
    // It slides to its place from where it was let go, not from where it stood.
    if (held && (at.kind === "beside" || at.kind === "top")) droppedAt(held.id, { y: event.clientY - held.grab });
    void land(at, paths);
  };

  leave = (event: DragEvent): void => {
    if (event.relatedTarget instanceof Node && this.root?.contains(event.relatedTarget)) return;
    this.halt();
  };

  /** The drag is over, dropped or let go. */
  end = (): void => {
    this.halt();
    this.held = null;
    for (const el of this.root?.querySelectorAll("[data-dragging]") ?? []) el.removeAttribute("data-dragging");
  };

  /** Shows nothing and waits for nothing, while the pointer is elsewhere. */
  private halt(): void {
    this.show(null);
    if (this.rest) clearTimeout(this.rest.timer);
    this.rest = null;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  /** Lights up where it would land. */
  private show(at: Landing | null): void {
    const { line, root } = this;
    for (const el of this.lit) el.removeAttribute("data-drop-into");
    this.lit = [];
    if (line) line.hidden = at?.kind !== "beside" && at?.kind !== "top";
    if (!at || at.kind === "refuse" || !root) return;
    const el = root.querySelector<HTMLElement>(`[data-row="${CSS.escape(at.kind === "move" ? at.on : at.row)}"]`);
    if (!el) return;
    if (at.kind === "into" || at.kind === "move") {
      // A whole section takes the drop, not its header alone.
      const lit = at.kind === "move" && at.project === null ? (el.closest("[data-section]") ?? el) : el;
      lit.setAttribute("data-drop-into", "");
      this.lit = [lit];
    } else if (line) {
      const box = el.getBoundingClientRect();
      const top = (at.after ? box.bottom : box.top) - root.getBoundingClientRect().top;
      line.style.top = `${top}px`;
      // Under what is open in the last row, it still stands as far out as that one.
      line.style.setProperty("--indent", (at.kind === "beside" && el.style.getPropertyValue("--indent")) || "0px");
      line.dataset.dropLine = at.after ? "after" : "before";
    }
  }

  /** Opens a closed row, or a folded section, that the pointer rests on. */
  private rested(event: DragEvent): void {
    const at = this.find(event.target);
    const id = at?.row ? at.row.id : at && at.el.closest("[data-row]") ? at.section.head : null;
    if (id === (this.rest?.id ?? null)) return;
    if (this.rest) clearTimeout(this.rest.timer);
    const { row, section } = at ?? {};
    const opens = row && row.fold !== null && !row.open && row.kind !== "archived" && !this.held?.studio && !draggedNotes()?.includes(row.path ?? "");
    const open = opens ? () => setOpen(row.fold!, true) : !row && id && section?.folded ? () => this.tree.unfold(section) : null;
    this.rest = id === null ? null : { id, timer: setTimeout(() => open?.(), REST_MS) };
  }

  /** Scrolls the list while the pointer is near its top or foot. */
  private scroll = (): void => {
    const scroller = this.root && scrollerOf(this.root);
    if (scroller) nudge(scroller, "y", this.y);
    this.frame = requestAnimationFrame(this.scroll);
  };
}
