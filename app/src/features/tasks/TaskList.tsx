// The list of tasks in their groups, with a line to type the next one in at
// the end of each. Only what is near the view is drawn.

import { useLayoutEffect, useMemo, type RefObject } from "react";

import { Button } from "../../ui/Button";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { RowGroup } from "../../ui/RowGroup";
import { RowList } from "../../ui/RowList";
import { RowWindow } from "../../ui/RowWindow";
import { StatusMark } from "../../ui/StatusMark";
import type { ListKeys } from "../../ui/useListKeys";
import type { AddTo } from "./add";
import { AddTask } from "./AddTask";
import type { TaskEntry } from "./entries";
import { LATE, type Grouping, type TaskGroup } from "./filters";
import { HEAD, heightOf, useGroupWindow } from "./group-window";
import { TaskLine } from "./TaskLine";

/** Where the cursor is wanted, for a new one: a group, and a number that is new each time. */
export interface Wanted {
  group: string;
  n: number;
}

interface Props {
  keys: ListKeys;
  scroller: RefObject<HTMLElement | null>;
  groups: readonly TaskGroup[];
  /** The rows' ids of each group, as the keys have them. */
  ids: ReadonlyMap<string, readonly string[]>;
  folded: ReadonlySet<string>;
  /** Where what is typed in a group goes; none for a group that takes nothing new. */
  adds: ReadonlyMap<string, AddTo>;
  entries: ReadonlyMap<string, TaskEntry>;
  by: Grouping;
  today: string;
  /** While words are typed to find by. */
  still: boolean;
  wanted: Wanted | null;
  projectOf(where: string): string | null;
  onTick(ids: string[]): void;
  onNew(group: string): void;
  onHere(): void;
  /** Moves what is overdue to today. */
  onToday(): void;
}

export function TaskList({ keys, scroller, groups, ids, folded, adds, entries, by, today, still, wanted, projectOf, onTick, onNew, onHere, onToday }: Props) {
  const head = by === "none" ? 0 : HEAD;
  const heights = useMemo(() => groups.map((group) => heightOf(group, head, folded.has(group.key), adds.has(group.key))), [groups, head, folded, adds]);
  const drawn = useGroupWindow(scroller, keys, heights, head);
  // The group a new one was asked for is drawn, wherever the list is scrolled to.
  const asked = wanted ? groups.findIndex((group) => group.key === wanted.group) : -1;
  const { toEnd } = drawn;
  useLayoutEffect(() => {
    if (asked >= 0 && wanted) toEnd(asked);
  }, [wanted, asked, toEnd]);
  const line = (id: string) => {
    const entry = entries.get(id);
    return entry && <TaskLine entry={entry} by={by} today={today} project={projectOf(entry.where)} onTick={onTick} />;
  };
  const draw = (group: TaskGroup) => {
    const to = adds.get(group.key);
    const rows = <RowWindow ids={ids.get(group.key) ?? []}>{line}</RowWindow>;
    const add = to && <AddTask key="add" name={group.label} to={to} today={today} wanted={wanted?.group === group.key ? wanted.n : 0} onHere={onHere} onLeave={keys.focus} />;
    if (by === "none") {
      return (
        <div key={group.key}>
          {rows}
          {add}
        </div>
      );
    }
    return (
      <RowGroup
        key={group.key}
        id={group.key}
        name={group.label}
        mark={group.status ? <StatusMark status={group.status} label="" /> : group.icon ? <IconOrEmoji icon={group.icon} /> : undefined}
        onNew={to ? onNew : undefined}
        newLabel="New to-do"
        actions={
          group.key === LATE ? (
            <Button size="sm" tone="quiet" className="kasten-tasks-late" onClick={onToday}>
              Move to today
            </Button>
          ) : undefined
        }
      >
        {rows}
        {add}
      </RowGroup>
    );
  };
  return (
    <RowList label="Tasks" keys={keys} still={still} room className="kasten-tasks-list">
      <div role="presentation" style={{ paddingTop: drawn.before, paddingBottom: drawn.after }}>
        {groups.slice(drawn.start, drawn.end).map(draw)}
      </div>
    </RowList>
  );
}
