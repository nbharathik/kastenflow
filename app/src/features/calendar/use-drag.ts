// Dragging chips and range bars between days with the browser's own drag and
// drop (no library): the days a drop would cover light up, a drop moves the
// note, and holding it over ‹ or › turns the page so it can go to another
// month. A bar moves as a whole, by as many days as it is carried; its right
// edge moves only its end.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { droppedAt } from "../../lib/drop";
import { DATE_DRAG, type CalendarActions, type Dragged } from "./actions";
import { carriesEvent, droppedEvent } from "./external/event-drag";
import type { TaskRow } from "../../lib/vault/types";
import type { ExternalEvent } from "./external/types";
import { itemId, landing } from "./layout";
import { rangeId } from "./ranges";

/** How long a chip rests on ‹ or › before the page turns. */
export const TURN_DELAY = 650;

type DragActions = Pick<CalendarActions, "dragStart" | "dragEnd" | "dragOver" | "dragLeave" | "drop" | "overNoDay" | "dropNoDay" | "dragStep" | "dragStepEnd">;

export interface DragCallbacks {
  /** What a drag from another calendar carries, by its id and kind. */
  find(carried: Carried): Dragged | undefined;
  /** `day` is null over the list of what has no day; `at` is the hour of a to-do, null for none, left out where it keeps its own. */
  drop(dragged: Dragged, day: string | null, at?: string | null): void;
  /** An event of a subscribed calendar dropped on a day: a note is made for that day; the event stays as it is. */
  event(dropped: ExternalEvent, day: string): void;
  turn(step: 1 | -1): void;
}

/** What the drag data says, so another calendar can take the drop. */
export interface Carried {
  kind: Dragged["kind"];
  id: string;
  from?: string;
}

export interface Drag {
  /** What is being dragged, by id: an item's or a range's, and a range's with
   * `#end` while its end is. */
  dragging: string | null;
  /** The days a drop where the pointer is would cover: the day under it for
   * a chip (or a drag from another calendar), all a range's days for a range. */
  lit: { start: string; end: string } | null;
  actions: DragActions;
}

/** A dragged thing's id, as chips and bars know it. */
export function draggedId(dragged: Dragged): string {
  if (dragged.kind === "item") return itemId(dragged.item);
  if (dragged.kind === "task") return taskId(dragged.task);
  if (dragged.kind === "page") return `page:${dragged.note.path}`;
  return dragged.kind === "range" ? rangeId(dragged.range) : `${rangeId(dragged.range)}#end`;
}

/** A to-do's id while it is on a day. */
export const taskId = (task: Pick<TaskRow, "path" | "line">) => `${task.path}:${task.line}`;

/** The day a drop there changes nothing. */
function homeDay(dragged: Dragged): string | null {
  if (dragged.kind === "item") return dragged.item.day;
  if (dragged.kind === "task") return dragged.task.due;
  if (dragged.kind === "page") return null;
  return dragged.kind === "range" ? dragged.from : dragged.range.end;
}

/** The days it would cover, dropped on `day`. */
const covers = (dragged: Dragged | null, day: string) => (!dragged || dragged.kind === "task" || dragged.kind === "page" ? { start: day, end: day } : landing(dragged, day));

/** Whether its day can be taken away by a drop: a to-do's, and the day a task page is due. */
const canLoseDay = (dragged: Dragged | null): boolean => dragged?.kind === "task" ? dragged.task.due !== null : dragged?.kind === "item" && dragged.item.key === "due" && dragged.item.note.tags.some((tag) => tag.toLowerCase() === "task");

/** Beside DATE_DRAG on a drag that can go on an hour: what is carried cannot be read before the drop. */
const TASK_DRAG = "application/x-kasten-task";
export const carriesTask = (event: { dataTransfer: DataTransfer }) => Array.from(event.dataTransfer.types).includes(TASK_DRAG);

const ours = (event: { dataTransfer: DataTransfer }) => Array.from(event.dataTransfer.types).includes(DATE_DRAG) || carriesEvent(event);

/** What a drop here does to what is carried: an event is copied to the day, a note or range moved. */
const effectOf = (event: { dataTransfer: DataTransfer }) => (carriesEvent(event) ? "copy" : "move");

function carried(event: { dataTransfer: DataTransfer }): Carried | null {
  try {
    const data = JSON.parse(event.dataTransfer.getData(DATE_DRAG)) as Carried;
    return typeof data?.id === "string" ? data : null;
  } catch {
    return null;
  }
}

export function useDrag(callbacks: DragCallbacks): Drag {
  // Set once the browser has its picture of the chip, which it fades.
  const [dragged, setDragged] = useState<Dragged | null>(null);
  // The day under the pointer, and what is over it (null from another calendar).
  const [over, setOver] = useState<{ day: string; what: Dragged | null } | null>(null);
  const latest = useRef(callbacks);
  useLayoutEffect(() => {
    latest.current = callbacks;
  });
  const current = useRef<Dragged | null>(null);
  /** Where on the chip the pointer holds it. */
  const grab = useRef({ x: 0, y: 0 });
  const turning = useRef<{ step: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  /** The wait before a drag's picture is taken, and what lets go of everything a drag holds without drawing again (for unmounting). */
  const starting = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const release = useRef<() => void>(() => {});
  // A view that goes away mid-drag leaves no listener on the window and no timer running.
  useEffect(() => () => release.current(), []);

  const actions = useMemo<DragActions>(() => {
    const stopTurning = () => {
      clearTimeout(turning.current?.timer);
      turning.current = null;
    };
    function letGo() {
      current.current = null;
      clearTimeout(starting.current);
      window.removeEventListener("mousemove", end);
      stopTurning();
    }
    function end() {
      letGo();
      setDragged(null);
      setOver(null);
    }
    release.current = letGo;
    return {
      dragStart: (what, event) => {
        current.current = what;
        const box = event.currentTarget.getBoundingClientRect();
        grab.current = { x: event.clientX - box.left, y: event.clientY - box.top };
        event.dataTransfer.effectAllowed = "move";
        const id = what.kind === "end" ? rangeId(what.range) : draggedId(what);
        event.dataTransfer.setData(DATE_DRAG, JSON.stringify({ kind: what.kind, id, from: what.kind === "range" ? what.from : undefined } satisfies Carried));
        if (what.kind === "task") event.dataTransfer.setData(TASK_DRAG, "");
        // After the browser has taken its picture of the chip.
        clearTimeout(starting.current);
        starting.current = setTimeout(() => {
          if (current.current !== what) return;
          setDragged(what);
          // No mouse moves reach the page during a drag: the first one means
          // it ended, even when the chip it began on left with a turned page.
          window.addEventListener("mousemove", end);
        }, 0);
      },
      dragEnd: end,
      dragOver: (day, event) => {
        if (!current.current && !ours(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = effectOf(event);
        const what = current.current;
        setOver((now) => (now?.day === day && now.what === what ? now : { day, what }));
      },
      dragLeave: (day, event) => {
        const next = event.relatedTarget as Node | null;
        if (next && event.currentTarget.contains(next)) return;
        setOver((now) => (now?.day === day ? null : now));
      },
      overNoDay: (event) => {
        if (!canLoseDay(current.current)) return false;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        return true;
      },
      dropNoDay: (event) => {
        const what = current.current;
        if (!what || !canLoseDay(what)) return;
        event.preventDefault();
        end();
        latest.current.drop(what, null);
      },
      drop: (day, event, at) => {
        const dropped = carriesEvent(event) ? droppedEvent(event) : null;
        if (dropped) {
          event.preventDefault();
          end();
          latest.current.event(dropped, day);
          return;
        }
        const found = carried(event);
        const what = current.current ?? (found ? latest.current.find(found) : undefined);
        if (!what) return end();
        event.preventDefault();
        end();
        if (homeDay(what) === day && !(what.kind === "task" && at !== undefined && at !== (what.task.at ?? null))) return;
        // It slides to its place from where it was let go; a range that only ends elsewhere stays where it begins.
        if (what.kind !== "end") droppedAt(draggedId(what), { x: event.clientX - grab.current.x, y: event.clientY - grab.current.y });
        latest.current.drop(what, day, at);
      },
      dragStep: (step, event) => {
        if (!current.current && !ours(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = effectOf(event);
        setOver(null);
        if (turning.current?.step === step) return;
        stopTurning();
        // Resting there keeps turning, a page each time.
        turning.current = {
          step,
          timer: setTimeout(() => {
            turning.current = null;
            latest.current.turn(step);
          }, TURN_DELAY),
        };
      },
      dragStepEnd: stopTurning,
    };
  }, []);

  const lit = useMemo(() => (over ? covers(over.what, over.day) : null), [over]);
  return { dragging: dragged ? draggedId(dragged) : null, lit, actions };
}
