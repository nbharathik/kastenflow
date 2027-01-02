// To-dos on a dashboard: the open ones that match, overdue first, with a
// field that adds one to a page. Ticking writes the page through the core.

import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";

import { useFlip } from "../../lib/flip";
import { isDay, shortDay } from "../../lib/dates";
import { rowName, withoutDay } from "../../lib/repeat";
import { useToday } from "../../lib/use-today";
import type { TaskRow } from "../../lib/vault/types";
import { titleOf } from "../workspace/names";
import { ThoughtRow } from "../../capture/ThoughtRow";
import { useThought } from "../../capture/use-thought";
import { useReading } from "../workspace/reading";
import { howFromView, useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { useUnsent } from "../workspace/unsent";
import { usePlaceState } from "../workspace/place-state";
import { DashEmpty, MoreToggle } from "./DashCard";
import { TaskDay } from "./TaskDay";
import { byUrgency, listedDone, rowKeys, useTaskList, useTaskRows } from "./task-rows";
import { openTodo, putTodos, tickTask } from "./todo-actions";
import { Tick } from "../../ui/Tick";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { lineIcon } from "../../ui/glyph";
import { useDelayed } from "../../ui/useDelayed";

interface TodoListProps {
  /** Which of the vault's to-dos to show. Keep it the same function between renders. */
  filter(row: TaskRow): boolean;
  /** The page "Add a to-do" writes to, if any, or how to find it (made on first use). */
  addTo?: AddTarget | null;
  /** Rows of this page leave out the page's name. */
  home?: string;
  /** What a row says about where it is: its page's name, or only its project's. */
  where?: "page" | "project";
  limit?: number;
  empty: ReactNode;
  /** A short list: no "Show done", and what does not fit is a link that goes
   * to the whole list instead of growing this one. */
  onMore?: () => void;
}

export function TodoList({ filter, addTo = null, home, where = "page", limit = 7, empty, onMore }: TodoListProps) {
  const rows = useTaskList();
  const [showDone, setShowDone] = usePlaceState("to-dos done", false);
  const [all, setAll] = usePlaceState("to-dos all", false);
  const today = useToday();
  const keys = useMemo(() => rowKeys(rows), [rows]);
  const mine = useMemo(() => (rows ?? []).filter(filter).sort(byUrgency), [rows, filter]);
  // Whether a to-do just added is among the ones past the end of the list.
  const hides = (path: string, text: string) => {
    if (all && !short) return false;
    const now = (useTaskRows.getState().rows ?? []).filter((r) => !listedDone(r) && filter(r)).sort(byUrgency);
    const same = (r: TaskRow) => r.path === path && r.text === text;
    return now.some(same) && !now.slice(0, limit).some(same);
  };
  const open = mine.filter((r) => !listedDone(r));
  const done = mine.filter(listedDone);
  const short = onMore !== undefined;
  const list = showDone && !short ? [...open, ...done] : open;
  const shown = all && !short ? list : list.slice(0, limit);
  const rowsBox = useRef<HTMLUListElement>(null);
  useFlip(rowsBox, shown.map((r) => keys.get(r)).join("\n"));
  return (
    <div className="kasten-todos">
      {addTo && <AddTodo target={addTo} hides={hides} />}
      {rows === null ? (
        <Skeleton rows={Math.min(3, limit)} />
      ) : list.length === 0 ? (
        <DashEmpty>{empty}</DashEmpty>
      ) : (
        <ul ref={rowsBox} className="kasten-todo-list">
          {shown.map((row) => (
            <TodoRow key={keys.get(row)} flip={keys.get(row)} row={row} today={today} showPage={row.path !== home} where={where} />
          ))}
        </ul>
      )}
      <div className="kasten-todo-foot">
        {short ? (
          list.length > limit && (
            <button type="button" className="kasten-dash-more" onClick={onMore}>
              {list.length - limit} more
            </button>
          )
        ) : (
          <>
            <MoreToggle total={list.length} shown={limit} open={all} onToggle={() => setAll((a) => !a)} />
            {done.length > 0 && (
              <button type="button" className="kasten-dash-more" onClick={() => setShowDone((s) => !s)}>
                {showDone ? "Hide done" : `Show ${done.length} done`}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** Lines that hold a list's place while it is read, so the card keeps its height; they show only once that takes a moment. */
function Skeleton({ rows }: { rows: number }) {
  const late = useDelayed(true);
  return (
    <div className="kasten-todo-skeleton" data-late={late} aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} className="kasten-todo-bone" />
      ))}
    </div>
  );
}

interface TodoRowProps {
  row: TaskRow;
  today: string;
  showPage: boolean;
  /** "project" names the project the page is in, or the page where it is in none, in quiet words. */
  where?: "page" | "project";
  /** Its name among the rows that glide to their places. */
  flip?: string | undefined;
  /** In a list of today's things: the time leads the line and the day is left out. */
  timed?: boolean;
}

/** The project a page is in, by name. Null for a page outside the projects. */
function projectName(path: string): string | null {
  const folder = /^projects\/([^/]+)\//.exec(path)?.[1];
  if (!folder) return null;
  const project = noteAt(useWorkspace.getState().notes, `projects/${folder}/_project.md`);
  return project ? titleOf(project) : folder;
}

/** A to-do. Its words open the page it is written in, at its line. */
export function TodoRow({ row, today, showPage, where = "page", flip, timed = false }: TodoRowProps) {
  const name = rowName(row);
  const inJournal = isDay(row.title);
  const page = inJournal ? shortDay(row.title) : row.title;
  // A journal page is named for its day, which would read as the day the to-do is due.
  const place = where === "project" && showPage ? (projectName(row.path) ?? (inJournal ? null : page)) : null;
  const open = (event: Parameters<typeof howFromView>[0]) => openTodo(row, howFromView(event));
  return (
    <li data-flip={flip} data-rove-row="" className={`kasten-todo${row.done ? " is-done" : ""}${showPage && where === "page" ? " is-placed" : ""}`}>
      <Tick
        data-rove=""
        checked={row.done}
        aria-label={name}
        onChange={() => void tickTask(row)}
        onKeyDown={(event) => {
          // Space ticks it, as any checkbox; Enter goes to where it is written.
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          open(event);
        }}
      />
      {timed && row.at && <span className="kasten-todo-time">{row.at}</span>}
      <span className="kasten-todo-body">
        <button type="button" className="kasten-todo-text" title={name} data-opens={where === "project" ? row.path : undefined} onClick={open}>
          {name}
        </button>
        {showPage && where === "page" && (
          <button type="button" className="kasten-todo-page" data-opens={row.path} title={`Open ${page}`} aria-label={`Open ${page}`} onClick={open}>
            <IconOrEmoji icon={inJournal ? lineIcon("journal") : row.icon || lineIcon("page")} /> {page}
          </button>
        )}
        {place && <span className="kasten-todo-place">{place}</span>}
        {!timed && <TaskDay row={row} today={today} className="kasten-todo-due" brief />}
      </span>
    </li>
  );
}

export type AddTarget = string | { key: string; find(): Promise<string | null> };

/** A field that stays focused when the page it writes to reloads. */
let refocus: { path: string; until: number } | null = null;

/** "Add a to-do…": writes a to-do to the target page, or to that of the project it names. `hides`: whether the list
 * under the field cuts off before the to-do, so that a notice says it was added. */
export function AddTodo({ target, hides }: { target: AddTarget; hides?(path: string, text: string): boolean }) {
  const path = typeof target === "string" ? target : target.key;
  const [text, setText] = useUnsent(`to-do ${path}`);
  const busy = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const reading = useReading();
  const field = useThought({ text, setText, box: input, reading, todo: true });
  useLayoutEffect(() => {
    if (refocus && refocus.path === path && Date.now() < refocus.until) input.current?.focus();
    refocus = null;
  }, [path]);
  return (
    <form
      className="kasten-todo-add"
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim() || busy.current) return;
        busy.current = true;
        refocus = { path, until: Date.now() + 4000 };
        void (async () => {
          const { project, markdown, line } = await field.read();
          const named = project && useWorkspace.getState().notes.find((n) => n.kind === "project" && n.project === project.slug)?.path;
          const page = named ?? (typeof target === "string" ? target : await target.find());
          const added = page !== null ? await putTodos(page, markdown, `Added “${withoutDay(line)}”`) : null;
          busy.current = false;
          if (!added) return;
          setText((now) => (now === text ? "" : now));
          field.reset();
          // It went where this list may not show it.
          const open = (path: string) => ({ label: "Open", run: () => useWorkspace.getState().openPath(path) });
          const { toast } = useWorkspace.getState();
          if (named && named !== path) return toast(`Added to “${project.title}”`, open(named));
          if (!hides) return;
          await useTaskRows.getState().load();
          if (hides(added.meta.path, line)) toast(`Added “${withoutDay(line)}”`, open(added.meta.path));
        })();
      }}
    >
      <span className="kasten-todo-box" aria-hidden="true" />
      <input
        ref={input}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          field.moved();
        }}
        onSelect={field.moved}
        onKeyDown={field.onKeyDown}
        placeholder="Add a to-do…"
        aria-label="Add a to-do"
      />
      <ThoughtRow field={field} className="kasten-todo-understood" />
    </form>
  );
}
