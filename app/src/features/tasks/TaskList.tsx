// The list of tasks in their groups. The "+" in a group's header opens a line
// to type the next one in, at its end. Only what is near the view is drawn.

import { useLayoutEffect, useMemo, type RefObject } from "react";

import { Button } from "../../ui/Button";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { RowGroup } from "../../ui/RowGroup";
import { RowList } from "../../ui/RowList";
import { RowWindow } from "../../ui/RowWindow";
import { StatusMark } from "../../ui/StatusMark";
import type { ListKeys } from "../../ui/useListKeys";
import { hasUnsent } from "../workspace/unsent";
import type { AddTo } from "./add";
import { AddTask, lineName } from "./AddTask";
import type { TaskEntry } from "./entries";
import { LATE, type Grouping, type TaskGroup } from "./filters";
import { HEAD, heightOf, useGroupWindow } from "./group-window";
import { TaskLine } from "./TaskLine";

/** The group whose line is open, for a new one, and a number that is new each time it is asked for. */
export interface Wanted {
  group: string;
  n: number;
  /** The cursor has come to it. */
  here?: boolean;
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
  /** The cursor is in the line of a group; and it has left it, `back` to the list. */
  onHere(group: string): void;
  onLeave(back: boolean): void;
  /** Moves what is overdue to today. */
  onToday(): void;
}

export function TaskList({ keys, scroller, groups, ids, folded, adds, entries, by, today, still, wanted, projectOf, onTick, onNew, onHere, onLeave, onToday }: Props) {
  const head = by === "none" ? 0 : HEAD;
  // The line to type in is there where it was asked for, where words wait in it, and where there is nothing else yet.
  const lined = useMemo(() => {
    const open = ({ key, label, items }: TaskGroup, to: AddTo) => by === "none" || items.length === 0 || wanted?.group === key || hasUnsent(lineName(label, to));
    return new Set(groups.filter((group) => adds.has(group.key) && open(group, adds.get(group.key)!)).map((group) => group.key));
  }, [groups, adds, by, wanted]);
  const heights = useMemo(() => groups.map((group) => heightOf(group, head, folded.has(group.key), lined.has(group.key))), [groups, head, folded, lined]);
  const drawn = useGroupWindow(scroller, keys, heights, head);
  // The group a new one was asked for is drawn, wherever the list is scrolled to.
  const asked = wanted ? groups.findIndex((group) => group.key === wanted.group) : -1;
  const { toEnd } = drawn;
  useLayoutEffect(() => {
    if (asked >= 0 && !wanted?.here) toEnd(asked);
  }, [wanted, asked, toEnd]);
  const line = (id: string) => {
    const entry = entries.get(id);
    return entry && <TaskLine entry={entry} by={by} today={today} project={projectOf(entry.where)} onTick={onTick} />;
  };
  const draw = (group: TaskGroup) => {
    const to = adds.get(group.key);
    const rows = <RowWindow ids={ids.get(group.key) ?? []}>{line}</RowWindow>;
    const asks = wanted?.group === group.key && !wanted.here;
    const add = to && lined.has(group.key) && <AddTask key="add" name={group.label} to={to} today={today} wanted={asks ? wanted.n : 0} onHere={() => onHere(group.key)} onLeave={onLeave} flip={`add ${group.key}`} />;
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
