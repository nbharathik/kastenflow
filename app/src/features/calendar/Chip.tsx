// One thing on a day, the same line in every view: its mark (a status that a
// press ticks, or the page's icon), its time and its words. A press opens it;
// it moves by drag or Alt+arrows where its day can be changed. Notes, to-dos
// and ranges move; mentions, notes made that day and the next times of a
// repeating to-do only open.

import { memo, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";

import { dayFrom, isDay } from "../../lib/dates";
import type { TaskRow } from "../../lib/vault/types";
import { Icon } from "../../ui/Icon";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { StatusButton } from "../../ui/StatusMark";
import { tickTasks } from "../dashboard/task-changes";
import { tickTask } from "../dashboard/todo-actions";
import type { Swatch } from "../panel/properties/schemas";
import { isOver, statusOf } from "../tasks/entries";
import { iconOf, titleOf } from "../workspace/names";
import { usePrefs } from "../workspace/prefs";
import { toneStyle, useCalendarActions, type CalendarActions, type Dragged } from "./actions";
import { addDays, type DateItem } from "./dates";
import { ExternalChip } from "./external/ExternalChip";
import { briefRange, chipTone, dayLabel, fullDay, isDone, isTaskPage, itemId, nudgeDays, rangeLabel, stretchDays, taskText, type Entry } from "./layout";
import { rangeDays, rangeId, type DateRange } from "./ranges";
import { taskId } from "./use-drag";

interface ChipProps {
  /** Its words on up to two lines, with a line of facts, where there is room. */
  large?: boolean;
}

/** Keeps the middle button from starting to scroll, so it can open a tab. */
export const noAutoScroll = (event: MouseEvent) => event.button === 1 && event.preventDefault();

const MOVE_HINT = "Drag it to another day, or Alt+← → a day and Alt+↑ ↓ a week";

export const RANGE_HINT = "Drag to move it, drag its right edge to change the last day; Alt+← / Alt+→ a day, Alt+↑ / Alt+↓ a week, Alt+Shift+← / → the last day";

/** A range's tooltip: title, keys and days, and what moves it. */
export function rangeTitle(range: DateRange): string {
  const days = rangeDays(range);
  const done = isDone(range.note) ? " (done)" : "";
  return `${titleOf(range.note)}\n${range.startKey} → ${range.endKey}: ${rangeLabel(range.start, range.end, dayFrom(0))}, ${days} ${days === 1 ? "day" : "days"}${done}\n${RANGE_HINT}`;
}

/** Keys on a focused range, bar or chip: Alt+arrows move it, Alt+Shift+←/→ its end, Enter opens it. */
export function onRangeKey(event: KeyboardEvent<HTMLElement>, range: DateRange, actions: CalendarActions): void {
  const stretch = stretchDays(event);
  const days = stretch ?? nudgeDays(event);
  if (days !== null) {
    // Before the window's Alt+← (Back) sees it.
    event.preventDefault();
    event.stopPropagation();
    actions.nudgeRange(range, days, stretch !== null);
  } else if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    actions.open(range.path, event);
  }
}

interface LineProps extends ChipProps {
  /** Its handle, by which the focus finds it again on another day. */
  id: string;
  kind: "note" | "range" | "task" | "mention" | "made" | "ghost";
  path: string;
  /** What it is called to who does not see it, and its tooltip. */
  label: string;
  hint: string;
  mark: ReactNode;
  at?: string | null;
  words: string;
  /** The line of facts of a large one. */
  meta?: ReactNode;
  /** Its days, at the end of the line. */
  span?: string;
  tone?: Swatch | null;
  done?: boolean;
  dragging?: boolean;
  /** What a drag of it carries; without it, it stays where it is. */
  carry?: Dragged;
  /** Space ticks it, where it can be ticked. */
  onTick?: () => void;
  /** Its own keys, before Enter and Space; true where it took one. */
  onKey?: (event: KeyboardEvent<HTMLElement>) => boolean;
}

/** The shared line. The mark stands beside the button that opens it, never inside: a button holds no button. */
function Line({ id, kind, path, label, hint, mark, at, words, meta, span, tone, done, dragging, large, carry, onTick, onKey }: LineProps) {
  const actions = useCalendarActions();
  const classes = [`kasten-cal-chip is-${kind}`, large && "is-large", tone && "has-tone", done && "is-done", dragging && "is-dragging"].filter(Boolean).join(" ");
  return (
    <div
      className={classes}
      style={tone ? toneStyle(tone) : undefined}
      data-task={kind === "task" ? "" : undefined}
      data-flip={kind === "note" || kind === "task" ? id : undefined}
      data-opens={path}
      draggable={carry !== undefined}
      onDragStart={carry && ((event) => actions.dragStart(carry, event))}
      onDragEnd={carry && actions.dragEnd}
    >
      <span className="kasten-cal-chip-icon">{mark}</span>
      <div
        role="button"
        // The day is the stop in the Tab order; ↑ and ↓ go through what is on it (use-grid-keys.ts).
        tabIndex={-1}
        className="kasten-cal-chip-open"
        data-chip={id}
        aria-label={label}
        title={hint}
        onClick={(event) => actions.open(path, event)}
        onMouseDown={noAutoScroll}
        onAuxClick={(event) => event.button === 1 && actions.open(path, "tab")}
        onKeyDown={(event) => {
          if (onKey?.(event)) {
            // Before the window's own Alt+← (Back) sees it.
            event.preventDefault();
            event.stopPropagation();
          } else if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            if (event.key === " " && onTick) onTick();
            else actions.open(path, event);
          }
        }}
      >
        <span className="kasten-cal-chip-title">
          {at && (
            <time className="kasten-cal-chip-time" dateTime={at}>
              {at}
            </time>
          )}
          {words}
        </span>
        {large && meta && <span className="kasten-cal-chip-meta">{meta}</span>}
        {span && <span className="kasten-cal-chip-span">{span}</span>}
      </div>
    </div>
  );
}

const PageMark = ({ icon }: { icon: string }) => (
  <span aria-hidden="true">
    <IconOrEmoji icon={icon} />
  </span>
);

/** "09:00 " before a label, or nothing. */
const atLabel = (at: string | null | undefined) => (at ? `${at} ` : "");

export const NoteChip = memo(function NoteChip({ item, tone, dragging, large }: ChipProps & { item: DateItem; tone: Swatch | null; dragging: boolean }) {
  const actions = useCalendarActions();
  const { note } = item;
  const title = titleOf(note);
  const done = isDone(note);
  const task = isTaskPage(note);
  const status = done ? "done" : statusOf(note.props.status);
  const tick = () => void tickTasks({ todos: [], pages: [note] }, !isOver(status));
  const meta = item.tag ? `${item.key} · #${item.tag}` : item.key;
  return (
    <Line
      id={itemId(item)}
      kind="note"
      path={item.path}
      label={title}
      hint={`${title}\n${meta}: ${fullDay(item.day)}${done ? " (done)" : ""}\n${MOVE_HINT}`}
      mark={task ? <StatusButton status={status} tabIndex={-1} does={isOver(status) ? "Open it again" : "Tick it"} onPress={tick} /> : <PageMark icon={iconOf(note)} />}
      words={title}
      meta={meta}
      tone={tone}
      done={done}
      dragging={dragging}
      large={large}
      carry={{ kind: "item", item }}
      onTick={task ? tick : undefined}
      onKey={(event) => {
        const days = nudgeDays(event);
        if (days !== null) actions.nudge(item, days);
        return days !== null;
      }}
    />
  );
});

/** A range in a day's list ("N more"): dragged from here, it moves as if
 * held by that day. */
export const RangeChip = memo(function RangeChip({ range, day, tone, dragging }: { range: DateRange; day: string; tone: Swatch | null; dragging: boolean }) {
  const actions = useCalendarActions();
  const title = titleOf(range.note);
  return (
    <Line
      id={rangeId(range)}
      kind="range"
      path={range.path}
      label={`${title}, ${rangeLabel(range.start, range.end, dayFrom(0))}`}
      hint={rangeTitle(range)}
      mark={<PageMark icon={iconOf(range.note)} />}
      words={title}
      span={briefRange(range.start, range.end, dayFrom(0))}
      tone={tone}
      done={isDone(range.note)}
      dragging={dragging}
      carry={{ kind: "range", range, from: day }}
      onKey={(event) => {
        const stretch = stretchDays(event);
        const days = stretch ?? nudgeDays(event);
        if (days !== null) actions.nudgeRange(range, days, stretch !== null);
        return days !== null;
      }}
    />
  );
});

const PageName = ({ task }: { task: TaskRow }) => (
  <>
    <IconOrEmoji icon={iconOf({ icon: task.icon, kind: "page" })} /> {task.title}
  </>
);

export const TaskChip = memo(function TaskChip({ task, dragging, large }: ChipProps & { task: TaskRow; dragging: boolean }) {
  const actions = useCalendarActions();
  const words = taskText(task);
  const tick = () => void tickTask(task);
  return (
    <Line
      id={taskId(task)}
      kind="task"
      path={task.path}
      label={`${atLabel(task.at)}${words}`}
      hint={`${atLabel(task.at)}To-do in “${task.title}”: ${task.text}\n${MOVE_HINT}; Space ticks it, Backspace takes its day away`}
      mark={<StatusButton status={task.done ? "done" : "todo"} tabIndex={-1} does={task.done ? "Open it again" : "Tick it"} onPress={tick} />}
      at={task.at}
      words={words}
      meta={<PageName task={task} />}
      done={task.done}
      dragging={dragging}
      large={large}
      carry={{ kind: "task", task }}
      onTick={tick}
      onKey={(event) => {
        const days = nudgeDays(event);
        const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
        if (days !== null && task.due) actions.placeTask(task, addDays(task.due, days));
        else if (plain && (event.key === "Backspace" || (event.key === "0" && usePrefs.getState().singleKeys))) actions.placeTask(task, null);
        else return false;
        return true;
      }}
    />
  );
});

/** A day on which a repeating to-do comes back: it opens its page. Only the to-do itself is ticked or moved. */
const GhostChip = memo(function GhostChip({ task, day, large }: ChipProps & { task: TaskRow; day: string }) {
  const words = taskText(task);
  return (
    <Line
      id={`${taskId(task)}@${day}`}
      kind="ghost"
      path={task.path}
      label={`${atLabel(task.at)}${words}, comes back this day`}
      hint={`${atLabel(task.at)}${words}\nComes back this day once the one before it is ticked`}
      mark={<Icon name="refresh" className="size-3.5" />}
      at={task.at}
      words={words}
      meta={<PageName task={task} />}
      large={large}
    />
  );
});

/** A note that names the day in its text (`[[2026-10-01]]`), or was made
 * on it: it opens, and it does not move (its day is not a property). */
const LinkChip = memo(function LinkChip({ path, icon, title, why, kind, large, at }: ChipProps & { path: string; icon: string; title: string; why: string; kind: "mention" | "made"; at?: string | null }) {
  const meta = kind === "mention" ? "Mentions this day" : "Made this day";
  return (
    <Line
      id={`${kind}:${path}`}
      kind={kind}
      path={path}
      label={`${atLabel(at)}${title}, ${meta.toLowerCase()}`}
      hint={`${atLabel(at)}${title}\n${why}`}
      mark={<PageMark icon={icon} />}
      at={at}
      words={title}
      meta={meta}
      large={large}
    />
  );
});

/** Any kind of entry, with its tone and drag state; `day` is the day it is
 * listed on (where a range is held when dragged from the list). */
export function EntryChip({ entry, colors, dragging, large, day }: ChipProps & { entry: Entry; colors: ReadonlyMap<string, string>; dragging: string | null; day: string }) {
  if (entry.kind === "task") return <TaskChip task={entry.task} dragging={dragging === taskId(entry.task)} large={large} />;
  if (entry.kind === "ghost") return <GhostChip task={entry.task} day={day} large={large} />;
  if (entry.kind === "event") return <ExternalChip part={entry.part} large={large} />;
  if (entry.kind === "mention") {
    const { mention } = entry;
    // A journal page is called by its day: "Journal, October 2".
    const title = mention.kind === "journal" && isDay(mention.title) ? `Journal, ${dayLabel(mention.title, dayFrom(0))}` : mention.title;
    return <LinkChip kind="mention" path={mention.path} icon={iconOf(mention)} title={title} why={`Mentions this day: “${mention.snippet}”`} large={large} at={mention.at} />;
  }
  if (entry.kind === "made") return <LinkChip kind="made" path={entry.note.path} icon={iconOf(entry.note)} title={titleOf(entry.note)} why={`Made this day${entry.note.excerpt ? `: “${entry.note.excerpt.slice(0, 120)}”` : ""}`} large={large} />;
  if (entry.kind === "range") return <RangeChip range={entry.range} day={day} tone={chipTone(entry.range, colors)} dragging={dragging === rangeId(entry.range)} />;
  return <NoteChip item={entry.item} tone={chipTone(entry.item, colors)} dragging={dragging === itemId(entry.item)} large={large} />;
}

/** A stable React key for an entry. */
export function entryKey(entry: Entry): string {
  if (entry.kind === "note") return itemId(entry.item);
  if (entry.kind === "range") return rangeId(entry.range);
  if (entry.kind === "task") return taskId(entry.task);
  if (entry.kind === "ghost") return `ghost:${taskId(entry.task)}`;
  if (entry.kind === "event") return entry.part.key;
  return `${entry.kind}:${entry.kind === "mention" ? entry.mention.path : entry.note.path}`;
}
