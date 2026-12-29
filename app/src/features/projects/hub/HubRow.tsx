// A project as one row: what it is, what to do next in it, how much is open,
// when it is due and what was worked on last. The columns stand under each other;
// where there is little room only the name and the next step are left.

import "./hub-rows.css";

import { memo, type ReactNode } from "react";

import { daysBetween, longDay, nearDay } from "../../../lib/dates";
import { selectEntry } from "../../../shell/select-entry";
import { IconButton } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { Row, useRowState } from "../../../ui/Row";
import { useRowList } from "../../../ui/RowList";
import { StatusButton, type Status } from "../../../ui/StatusMark";
import { HiddenMark } from "../../hidden-from-ai/HiddenMark";
import { iconOf } from "../../workspace/names";
import { howFrom, useWorkspace } from "../../workspace/store";
import type { TaskKeys } from "../tasks/model";
import { openOf, progressOf } from "./hub-model";
import type { ColumnId } from "./hub-prefs";
import { agoShort } from "./hub-text";
import { StepCell } from "./page/Step";
import type { Since } from "./page/since";
import { standingLine } from "./page/standing";
import type { ProjectItem } from "./page/item";
import type { HubActions } from "./page/way-props";

const MARKS: Record<string, Status> = { Active: "doing", Paused: "someday", Done: "done", Other: "todo" };
export const markOf = (status: string): Status => MARKS[status] ?? "todo";

interface Props {
  item: ProjectItem;
  /** When the summaries were read, for "2 h ago". */
  now: number;
  today: string;
  keys: TaskKeys;
  columns: readonly ColumnId[];
  pinned: boolean;
  /** What others changed in it since the person last looked. */
  since: Since | undefined;
  onSince(folder: string): void;
  /** Lists what was worked on last in it. */
  onLatest(folder: string): void;
  typing: boolean;
  onType(folder: string | null): void;
  actions: HubActions;
}

const lower = (day: string) => day.replace(/^(Today|Tomorrow|Yesterday)$/, (word) => word.toLowerCase());

function Open({ item }: { item: ProjectItem }) {
  const { done, total } = progressOf(item.s);
  const open = openOf(item.s);
  if (total === 0) return null;
  return <span title={`${done} of ${total} to-dos done`}>{open === 0 ? "All done" : `${open} open`}</span>;
}

/** "Talk in 9 days": a day that is fixed and comes before the deadline. */
export function fixedWords(title: string, day: string, today: string): string {
  const days = daysBetween(today, day);
  return `${title} ${days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`}`;
}

function Deadline({ item, today, onEdit }: { item: ProjectItem; today: string; onEdit(): void }) {
  const { due, fixed, s, title } = item;
  const tab = useRowState(item.folder).current ? 0 : -1;
  const over = due !== null && due < today && !s.archived && s.status === "Active";
  if (fixed && !over && (due === null || fixed.day < due)) {
    const words = fixedWords(fixed.title, fixed.day, today);
    return (
      <button type="button" tabIndex={-1} className="kasten-prow-day" aria-label={`Open ${fixed.title}, ${longDay(fixed.day)}`} title={`${words}, ${longDay(fixed.day)}${due ? `. Deadline: ${longDay(due)}` : ""}`} onClick={(event) => useWorkspace.getState().openPath(fixed.path, howFrom(event))}>
        <span>{fixed.title}</span>
        <span>{words.slice(fixed.title.length + 1)}</span>
      </button>
    );
  }
  return (
    <button type="button" tabIndex={tab} className="kasten-prow-day" data-over={over || undefined} data-none={due === null || undefined} aria-haspopup="menu" aria-label={due ? `Deadline of “${title}”: ${longDay(due)}${over ? ", passed" : ""}` : `Set the deadline of “${title}”`} title={due ? `${longDay(due)} (D)` : "Set the deadline (D)"} onClick={onEdit}>
      {due && lower(nearDay(due, today))}
    </button>
  );
}

function Last({ item, now, onLatest }: { item: ProjectItem; now: number; onLatest(folder: string): void }) {
  const { last } = item;
  if (!last) return null;
  // Its own page would say the name of the row again.
  const title = last.path === item.s.path ? "Project page" : last.title.trim() || "Untitled";
  return (
    <>
      <button type="button" tabIndex={-1} className="kasten-prow-last" aria-label={`Open ${title}, worked on ${agoShort(last.modified, now)}`} title={`Open “${title}”`} onClick={(event) => useWorkspace.getState().openPath(last.path, howFrom(event))}>
        <span>{title}</span>
        <span>{agoShort(last.modified, now)}</span>
      </button>
      <button type="button" tabIndex={-1} className="kasten-prow-more" aria-haspopup="menu" aria-label={`Worked on last in “${item.title}”`} title="More of it (O)" onClick={() => onLatest(item.folder)}>
        <Icon name="chevron-down" className="size-3" />
      </button>
    </>
  );
}

export const HubRow = memo(function HubRow({ item, now, today, keys, columns, pinned, since, onSince, onLatest, typing, onType, actions }: Props) {
  const { s, folder, title } = item;
  const list = useRowList();
  const stands = standingLine(item.standing, today);
  const worry = item.standing?.state ?? (s.health === "Blocked" ? "Stuck" : s.health);
  const cells: Record<ColumnId, ReactNode> = {
    progress: <Open item={item} />,
    deadline: <Deadline item={item} today={today} onEdit={() => actions.edit(folder, "day")} />,
    last: <Last item={item} now={now} onLatest={onLatest} />,
    standing: stands && (
      <span className="kasten-prow-quiet" title={stands}>
        {stands}
      </span>
    ),
    tags: item.tags.length > 0 && <span className="kasten-prow-quiet">{item.tags.map((t) => `#${t}`).join(" ")}</span>,
  };
  return (
    <Row
      id={folder}
      title={title}
      className="kasten-prow"
      done={s.archived || s.status === "Done"}
      mark={<StatusButton status={markOf(s.status)} label={`${s.archived ? "Archived" : s.status}`} does={`Change the status of “${title}”`} onPress={() => actions.edit(folder, "status")} />}
      actions={
        <IconButton
          icon="more"
          size="sm"
          label={`More for ${title}`}
          title="More"
          aria-haspopup="menu"
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            actions.menu(folder, { x: box.left, y: box.bottom + 4 }, event.currentTarget, list ? selectEntry(list.keys, folder) : undefined);
          }}
        />
      }
    >
      <span className="kasten-prow-cells" data-columns={columns.join(" ")}>
        <span className="kasten-prow-name" title={title}>
          <IconOrEmoji icon={iconOf({ icon: s.icon, kind: "project" })} />
          <span className="kasten-prow-title">{title}</span>
          {pinned && (
            <span role="img" aria-label="Pinned" title="Pinned" className="kasten-prow-pin">
              <Icon name="pin" className="size-3 rotate-45" />
            </span>
          )}
          <HiddenMark path={s.path} iconClass="size-3" />
          {(worry === "At risk" || worry === "Stuck") && (
            <span className="kasten-prow-worry" data-state={worry}>
              {worry}
            </span>
          )}
          {since && (
            <button type="button" tabIndex={-1} className="kasten-prow-since" aria-haspopup="menu" title="Since you last looked" onClick={() => onSince(folder)}>
              {since.text}
            </button>
          )}
        </span>
        <span className="kasten-prow-cell is-step">
          <StepCell item={item} today={today} keys={keys} typing={typing} onType={onType} />
        </span>
        {columns.map((id) => (
          <span key={id} className={`kasten-prow-cell is-${id}`}>
            {cells[id]}
          </span>
        ))}
      </span>
    </Row>
  );
});
