// The projects as a list: each with its next step, how much is open, its
// deadline and what was worked on last. It is the app's own list
// (useListKeys): the arrows, Space to look beside, X to pick, S and D for the
// status and the deadline, T ticks the next step, Del to the trash. P pins,
// and Alt with ↑ or ↓ gives a project another place, as dragging it does;
// dragged into another status it takes that one.

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import type { ProjectSummary } from "../../../lib/vault/project-types";
import { selectEntry } from "../../../shell/select-entry";
import { Icon } from "../../../ui/Icon";
import { RowGroup } from "../../../ui/RowGroup";
import { RowList } from "../../../ui/RowList";
import { RowWindow } from "../../../ui/RowWindow";
import { StatusMark, type Status } from "../../../ui/StatusMark";
import { useListKeys, useListState, type ListGroup, type ListKeys, type OpenEvent } from "../../../ui/useListKeys";
import { usePrefs } from "../../workspace/prefs";
import { moveProject } from "../../workspace/project-actions";
import { howFrom } from "../../workspace/store";
import { changeProjectState } from "../state/state-actions";
import { tick } from "../tasks/actions";
import { askToTrash } from "../trash/request";
import { archiveProject, pageOf, togglePin } from "./hub-actions";
import { landing, neighbour, statusOfGroup, type HubGroup } from "./hub-groups";
import type { SortId } from "./hub-model";
import { HubMenus, type Asked } from "./HubMenus";
import { COLUMNS, type ColumnId } from "./hub-prefs";
import { HubRow } from "./HubRow";
import { leave, leftAt } from "./page/left";
import { crossTo, useEntered, wayOut } from "./page/sections";
import type { Since } from "./page/since";
import type { WayProps } from "./page/way-props";
import { PickedBar, TrashMany } from "./PickedProjects";
import { useRowDrag, type Drop } from "./use-row-drag";

const MARKS: Record<string, Status> = { "group:active": "doing", "group:paused": "someday", "group:done": "done", "group:other": "todo" };

interface Props extends WayProps {
  /** The vault, whose row the keys were on is remembered. */
  vault: string;
  folded: readonly string[];
  onFolded(folded: string[]): void;
  /** The folders in the order kept by hand, or null while the list is in another order or not whole. */
  order: readonly string[] | null;
  pinned: ReadonlySet<string>;
  columns: readonly ColumnId[];
  sort: SortId;
  onSort(sort: SortId): void;
  since: ReadonlyMap<string, Since>;
  onSince(folder: string): void;
  onLatest(folder: string): void;
  /** The project whose next step is being typed in its row. */
  typing: string | null;
  onType(folder: string | null): void;
  /** The list follows a filter as it is typed. */
  still: boolean;
}

export function HubList({ vault, items, groups, group: groupedBy, folded, onFolded, order, now, today, keys: taskWords, pinned, columns, sort, onSort, since, onSince, onLatest, typing, onType, beside, actions, still }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [trashing, setTrashing] = useState<ProjectSummary[] | null>(null);
  const byFolder = useMemo(() => new Map([...items, ...groups.flatMap((g) => g.items)].map((i) => [i.folder, i])), [items, groups]);
  const rows = useMemo<ListGroup[]>(() => groups.map((g) => ({ id: g.id, folded: folded.includes(g.id), items: g.items.map((i) => i.folder) })), [groups, folded]);

  const some = (ids: readonly string[]) => ids.flatMap((id) => byFolder.get(id)?.s ?? []);
  /** Opens a menu for the projects: at the bar while some are picked, else at the row. */
  const ask = (kind: Asked["kind"], ids: readonly string[]) => {
    const projects = some(ids);
    if (projects.length === 0) return;
    if (kind === "status") actions.moved();
    const bar = box.current?.querySelector(".ui-pickbar")?.getBoundingClientRect();
    const row = document.getElementById(keys.domId(ids[0]!))?.getBoundingClientRect();
    const at = keys.state.picked.size > 0 && bar ? { x: bar.left, y: bar.top } : { x: (row?.left ?? 0) + 40, y: row?.bottom ?? 0 };
    setAsked({ kind, projects, ...at });
  };
  const trash = (ids: readonly string[]) => {
    const projects = some(ids);
    // One is asked about where a project always is; several in one question.
    if (projects.length === 1) askToTrash(projects[0]!.path);
    else if (projects.length > 1) setTrashing(projects);
  };
  const keys: ListKeys = useListKeys({
    rows,
    main: true,
    pickable: true,
    peek: beside,
    onPeek: (id) => actions.peek(id),
    onOpen: (id: string, event: OpenEvent) => actions.open(id, howFrom(event)),
    onFold: (id, shut) => onFolded(shut ? [...folded.filter((g) => g !== id), id] : folded.filter((g) => g !== id)),
    onMenu: (id, at) => actions.menu(id, at, null, selectEntry(keys, id)),
    actions: {
      status: (ids) => ask("status", ids),
      date: (ids) => ask("date", ids),
      // The next steps of all that are picked, as one change.
      tag: (ids) => {
        const steps = ids.flatMap((id) => byFolder.get(id)?.next ?? []).filter((step) => step.line || step.note);
        if (steps.length > 0) void tick(steps, taskWords);
      },
      trash,
      all: (ids) => {
        const at = document.getElementById(keys.domId(ids[0]!))?.getBoundingClientRect();
        if (at) actions.menu(ids[0]!, { x: at.left + 24, y: at.bottom }, null, selectEntry(keys, ids[0]!));
      },
    },
    textOf: (id) => byFolder.get(id)?.title ?? "",
  });
  useEntered(keys);
  // The row the keys were on when the page was left.
  useEffect(() => {
    const was = leftAt<string>(vault, "row");
    if (was && keys.state.current === null && keys.shape.at.has(was)) keys.adopt({ current: was, place: keys.shape.at.get(was)! });
    return () => leave(vault, "row", keys.state.current);
  }, [keys, vault]);

  const asHub = useMemo(() => groups.map((g) => ({ ...g, items: g.items.map((i) => i.s) })) as unknown as HubGroup[], [groups]);
  const beforeOrAfter = (folder: string, target: string, after: boolean) => {
    if (!order) return;
    actions.moved();
    moveProject(order, order.indexOf(folder), landing(order, order.indexOf(folder), target, after));
  };
  const groupOf = (id: string) => groups.find((g) => g.id === id || g.items.some((i) => i.folder === id))?.id;
  const allow = (folder: string, over: string, after: boolean): Drop | null => {
    const [from, to] = [groupOf(folder), groupOf(over)];
    if (from === undefined || to === undefined) return null;
    if (from !== to) return to === "group:archived" || (groupedBy === "status" && statusOfGroup(to) !== null) ? { kind: "into", group: to } : null;
    const fits = order !== null && from !== "group:archived" && over !== folder && byFolder.has(over) && pinned.has(over) === pinned.has(folder);
    return fits ? { kind: "beside", folder: over, after } : null;
  };
  const drop = async (folder: string, to: Drop) => {
    if (to.kind === "beside") return beforeOrAfter(folder, to.folder, to.after);
    const s = byFolder.get(folder)?.s;
    if (!s) return;
    actions.moved();
    if (to.group === "group:archived") return void (await archiveProject(s, true));
    const status = statusOfGroup(to.group);
    if (s.archived && !(await archiveProject(s, false))) return;
    actions.moved();
    if (status && s.status !== status) await changeProjectState(pageOf(s), { status });
  };
  const startDrag = useRowDrag({ box, allow, drop: (folder, to) => void drop(folder, to) });

  /** The keys of this list alone. They run before the list's own. */
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const { current } = keys.state;
    if (current === null || event.ctrlKey || event.metaKey || event.shiftKey || (event.target as HTMLElement).closest("button, input")) return;
    if (!event.altKey) {
      const by = wayOut(keys, event.key);
      const root = box.current?.closest<HTMLElement>(".kasten-hub");
      if (by === -1 && root && crossTo(root, event.currentTarget, by)) return event.preventDefault();
    }
    if (!byFolder.has(current)) return;
    if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      const step = event.key === "ArrowUp" ? -1 : 1;
      const other = order && neighbour(asHub, pinned, current, step);
      if (!other) return;
      beforeOrAfter(current, other, step === 1);
      requestAnimationFrame(() => keys.reveal(current));
    } else if (!event.altKey && event.key.toLowerCase() === "p" && usePrefs.getState().singleKeys) {
      event.preventDefault();
      if (event.repeat) return;
      actions.moved();
      keys.subjects().forEach(togglePin);
    }
  };

  const row = useCallback(
    (id: string) => {
      const item = byFolder.get(id);
      return item ? <HubRow item={item} now={now} today={today} keys={taskWords} columns={columns} pinned={pinned.has(id)} since={since.get(id)} onSince={onSince} onLatest={onLatest} typing={typing === id} onType={onType} actions={actions} /> : null;
    },
    [byFolder, now, today, taskWords, columns, pinned, since, onSince, onLatest, typing, onType, actions],
  );

  return (
    <div ref={box} className="kasten-hub-list" onKeyDown={onKeyDown} onPointerDown={startDrag}>
      <Heads columns={columns} sort={sort} onSort={onSort} />
      <RowList label="Project list" keys={keys} still={still}>
        {rows.map((group, i) => {
          const { id, name } = groups[i]!;
          const mark = MARKS[id];
          return (
            <RowGroup key={id} id={id} name={name} mark={mark ? <StatusMark status={mark} label="" /> : id === "group:archived" || id === "group:only-archived" ? <Icon name="archive" className="size-3.5" /> : undefined}>
              <RowWindow ids={group.items}>{row}</RowWindow>
            </RowGroup>
          );
        })}
      </RowList>
      <Bar moved={actions.moved} keys={keys} total={groups.reduce((n, g) => n + g.items.length, 0)} onAsk={ask} onTrash={trash} />
      {asked && <HubMenus asked={asked} onAsk={setAsked} onClose={() => setAsked(null)} />}
      {trashing && <TrashMany projects={trashing} onClose={() => setTrashing(null)} onDone={keys.clear} />}
    </div>
  );
}

/** The names of the columns; a press sorts by one, and once more goes back to the person's own order. */
function Heads({ columns, sort, onSort }: { columns: readonly ColumnId[]; sort: SortId; onSort(sort: SortId): void }) {
  const head = (id: string, label: string, by?: SortId) =>
    by ? (
      <button key={id} type="button" className={`is-${id}`} aria-pressed={sort === by} title={sort === by ? "Back to your own order" : `Sort by ${label.toLowerCase()}`} onClick={() => onSort(sort === by ? "manual" : by)}>
        {label}
        {sort === by && <Icon name="chevron-down" className="size-3" />}
      </button>
    ) : (
      <span key={id} className={`is-${id}`}>
        {label}
      </span>
    );
  return (
    <div className="kasten-prow-heads">
      <span className="kasten-prow-cells" data-columns={columns.join(" ")}>
        {head("name", "Name", "name")}
        {head("step", "Next step")}
        {columns.map((id) => {
          const column = COLUMNS.find((c) => c.id === id)!;
          return head(id, column.label, column.sort);
        })}
      </span>
    </div>
  );
}

function Bar({ moved, keys, total, onAsk, onTrash }: { moved(): void; keys: ListKeys; total: number; onAsk(kind: Asked["kind"], ids: readonly string[]): void; onTrash(ids: readonly string[]): void }) {
  const count = useListState(keys, (s) => s.picked.size);
  return <PickedBar count={count} total={total} onPickAll={keys.pickAll} onClear={keys.clear} onAsk={(kind) => onAsk(kind, keys.subjects())} onPin={() => (moved(), keys.subjects().forEach(togglePin))} onTrash={() => onTrash(keys.subjects())} />;
}
