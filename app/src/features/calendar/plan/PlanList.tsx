// What has no day yet, beside the week: to-dos and task pages, by project.
// Dragged onto a day or an hour they get it; a to-do dragged back here loses
// its day. By keys: ↑ ↓ choose, 1 to 7 put it on that day of the week shown,
// D types a day and an hour ("tue 14:00").

import "./plan.css";

import { memo, useContext, useMemo, useRef, useState, type DragEvent } from "react";

import { shortDay } from "../../../lib/dates";
import { useToday } from "../../../lib/use-today";
import type { MenuEntry } from "../../../shell/menu-types";
import { PointMenu } from "../../../shell/PointMenu";
import { IconButton } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { Icon } from "../../../ui/Icon";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { Row } from "../../../ui/Row";
import { RowGroup } from "../../../ui/RowGroup";
import { RowList } from "../../../ui/RowList";
import { RowWindow } from "../../../ui/RowWindow";
import { SearchField } from "../../../ui/SearchField";
import { EmptyState } from "../../../ui/States";
import { StatusButton } from "../../../ui/StatusMark";
import { useListField, useListKeys } from "../../../ui/useListKeys";
import { tickTasks } from "../../dashboard/task-changes";
import { useTaskList } from "../../dashboard/task-rows";
import { listEntries, type TaskEntry } from "../../tasks/entries";
import { howFromView, useWorkspace } from "../../workspace/store";
import { projects } from "../../workspace/tree";
import { ActionsContext, type Dragged } from "../actions";
import { dayLabel } from "../layout";
import { undated } from "./groups";
import { placeDragged } from "./place";

const ROW = 28;

const carriedOf = (entry: TaskEntry): Extract<Dragged, { kind: "task" | "page" }> => (entry.row ? { kind: "task", task: entry.row } : { kind: "page", note: entry.note! });

const PlanRow = memo(function PlanRow({ entry, onDay }: { entry: TaskEntry; onDay(id: string): void }) {
  const actions = useContext(ActionsContext);
  return (
    <Row
      id={entry.id}
      title={entry.name}
      draggable
      onDragStart={(event: DragEvent<HTMLElement>) => actions?.dragStart(carriedOf(entry), event)}
      onDragEnd={() => actions?.dragEnd()}
      mark={<StatusButton status={entry.status} does="Tick it" onPress={() => void tickTasks({ todos: entry.row ? [entry.row] : [], pages: entry.note ? [entry.note] : [] }, true)} />}
      actions={<IconButton icon="calendar" size="sm" label={`Give “${entry.name}” a day`} title="Give it a day (D)" onClick={() => onDay(entry.id)} />}
    />
  );
});

interface Props {
  /** The seven days shown. */
  week: readonly string[];
  /** Asked for in a calendar with little room, where it stays hidden otherwise (pref.ts). */
  asked?: boolean;
  /** Puts the list away. */
  onClose(): void;
}

export function PlanList({ week, asked = false, onClose }: Props) {
  const actions = useContext(ActionsContext);
  const notes = useWorkspace((s) => s.notes);
  const rows = useTaskList();
  const today = useToday();
  const [text, setText] = useState("");
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [dating, setDating] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [over, setOver] = useState(false);
  const section = useRef<HTMLElement>(null);

  const entries = useMemo(() => listEntries(rows ?? [], notes), [rows, notes]);
  const groups = useMemo(() => undated(entries, projects(notes), text), [entries, notes, text]);
  const byId = useMemo(() => new Map(groups.flatMap((group) => group.items.map((entry) => [entry.id, entry] as const))), [groups]);
  const ids = useMemo(() => new Map(groups.map((group) => [group.key, group.items.map((entry) => entry.id)])), [groups]);
  // While something is looked for, nothing that was found is folded away.
  const shape = useMemo(() => groups.map((group) => ({ id: group.key, items: ids.get(group.key)!, folded: !text && folded.has(group.key) })), [groups, ids, folded, text]);

  const place = (id: string | undefined, day: string, at?: string | null) => {
    const entry = id === undefined ? undefined : byId.get(id);
    if (entry) placeDragged(carriedOf(entry), day, at);
  };
  const open = (id: string, event: Parameters<typeof howFromView>[0]) => {
    const entry = byId.get(id);
    if (entry) useWorkspace.getState().openPath(entry.path, howFromView(event));
  };
  const keys = useListKeys({
    rows: shape,
    onOpen: (id, event) => open(id, event as Parameters<typeof howFromView>[0]),
    onFold: (group, shut) =>
      setFolded((now) => {
        const next = new Set(now);
        if (shut) next.add(group);
        else next.delete(group);
        return next;
      }),
    actions: { date: ([id]) => id !== undefined && setDating(id) },
    keys: Object.fromEntries(week.map((day, i) => [String(i + 1), ([id]: string[]) => place(id, day)])),
    onMenu: (id, at) => byId.has(id) && setMenu({ id, ...at }),
    textOf: (id) => byId.get(id)?.name ?? "",
  });
  const field = useListField(keys, "grid");
  const items = (id: string): MenuEntry[] => [
    ...week.map((day, i) => ({ label: dayLabel(day, today), hint: String(i + 1), onSelect: () => place(id, day) })),
    "divider",
    { label: "Pick a day and an hour…", icon: <Icon name="calendar" className="size-4" />, hint: "D", onSelect: () => setDating(id) },
    { label: "Open its page", icon: <Icon name="page" className="size-4" />, hint: "Enter", onSelect: () => open(id, {}) },
  ];

  const dated = dating === null ? undefined : byId.get(dating);
  return (
    <section
      ref={section}
      aria-label="Without a day"
      className={`kasten-plan${over ? " is-over" : ""}`}
      data-asked={asked ? "" : undefined}
      onDragOver={(event) => setOver(actions?.overNoDay(event) ?? false)}
      onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && setOver(false)}
      onDrop={(event) => {
        setOver(false);
        actions?.dropNoDay(event);
      }}
    >
      <header className="kasten-plan-head">
        <h2>No day yet</h2>
        <span className="kasten-plan-count">{rows ? groups.reduce((n, group) => n + group.items.length, 0).toLocaleString() : ""}</span>
        <IconButton icon="close" size="sm" label="Hide the list" title="Hide the list (P)" onClick={onClose} />
      </header>
      <SearchField value={text} onChange={setText} placeholder="Find a to-do" size="sm" input={field} />
      {dated && (
        <div className="kasten-plan-day">
          <span title={dated.name}>{dated.name}</span>
          <DateField
            key={dated.id}
            autoFocus
            time={dated.row !== null}
            label={`Day for “${dated.name}”`}
            placeholder={`${shortDay(week[0]!)}${dated.row ? " 14:00" : ""}`}
            value=""
            onChange={(value) => value && place(dated.id, value.slice(0, 10), dated.row ? value.slice(11, 16) || null : undefined)}
            onLeave={(how) => {
              setDating(null);
              if (how !== "blur") keys.focus();
            }}
          />
        </div>
      )}
      <div className="kasten-plan-rows" data-keep-scroll="plan">
        {rows && groups.length === 0 ? (
          <EmptyState title={text ? "Nothing found" : "Every to-do has a day"} />
        ) : (
          <RowList label="To-dos without a day" keys={keys} size="nav" still={text !== ""}>
            {groups.map((group) => (
              <RowGroup key={group.key} id={group.key} name={group.label} mark={<IconOrEmoji icon={group.icon} />}>
                <RowWindow ids={ids.get(group.key)!} height={ROW}>
                  {(id) => {
                    const entry = byId.get(id);
                    return entry && <PlanRow entry={entry} onDay={setDating} />;
                  }}
                </RowWindow>
              </RowGroup>
            ))}
          </RowList>
        )}
      </div>
      {menu && <PointMenu x={menu.x} y={menu.y} label="Give it a day" items={items(menu.id)} onClose={() => setMenu(null)} />}
    </section>
  );
}
