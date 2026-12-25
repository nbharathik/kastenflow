// The projects as a list in groups: what is active, paused, done and, folded,
// archived. It is the app's own list (useListKeys): the arrows, Space to look
// beside, X to pick, S, D and Del to act. P pins, and Alt with ↑ or ↓ gives a
// project another place, as dragging it does; dragged into another group it
// takes that group's status.

import { useCallback, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { useToday } from "../../../lib/use-today";
import type { ProjectSummary } from "../../../lib/vault/project-types";
import { ConfirmDialog } from "../../../ui/ConfirmDialog";
import { Icon } from "../../../ui/Icon";
import { PickAction, PickBar, PickDivider } from "../../../ui/PickBar";
import { RowGroup } from "../../../ui/RowGroup";
import { RowList } from "../../../ui/RowList";
import { RowWindow } from "../../../ui/RowWindow";
import { StatusMark, type Status } from "../../../ui/StatusMark";
import { useListKeys, useListState, type ListGroup, type ListKeys, type OpenEvent } from "../../../ui/useListKeys";
import { announce, trashAll } from "../../library/bulk";
import { usePeek } from "../../peek/store";
import { usePlaceState } from "../../workspace/place-state";
import { usePrefs } from "../../workspace/prefs";
import { moveProject } from "../../workspace/project-actions";
import { howFrom, useWorkspace } from "../../workspace/store";
import { changeProjectState } from "../state/state-actions";
import { ProjectsTake } from "../trash/ProjectsTake";
import { askToTrash } from "../trash/request";
import type { CardActions } from "./CardParts";
import { archiveProject, openPageOf, pageOf, togglePin } from "./hub-actions";
import { FOLDED, landing, neighbour, statusOfGroup, type GroupId, type HubGroup } from "./hub-groups";
import { HubMenus, type Asked } from "./HubMenus";
import { HubRow } from "./HubRow";
import { useRowDrag, type Drop } from "./use-row-drag";

const MARKS: Partial<Record<GroupId, Status>> = { "group:active": "doing", "group:paused": "someday", "group:done": "done", "group:other": "todo" };

interface Props {
  groups: readonly HubGroup[];
  /** The folders in the order kept by hand, or null while the list is in another order or not whole. */
  order: readonly string[] | null;
  now: number;
  pinned: ReadonlySet<string>;
  /** The day each project's page says it is due, by folder. */
  dues: ReadonlyMap<string, string>;
  actions: CardActions;
  /** The list follows a search as it is typed. */
  still: boolean;
}

export function HubList({ groups, order, now, pinned, dues, actions, still }: Props) {
  const today = useToday();
  const box = useRef<HTMLDivElement>(null);
  const [folded, setFolded] = usePlaceState<readonly string[]>("folded", FOLDED);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [trashing, setTrashing] = useState<ProjectSummary[] | null>(null);
  const byFolder = useMemo(() => new Map(groups.flatMap((g) => g.items.map((s) => [s.folder, s] as const))), [groups]);
  const rows = useMemo<ListGroup[]>(() => groups.map((g) => ({ id: g.id, folded: folded.includes(g.id), items: g.items.map((s) => s.folder) })), [groups, folded]);
  const beside = usePeek((s) => s.peek?.path ?? null);
  const peek = useMemo(() => (beside === null ? null : ([...byFolder.values()].find((s) => s.path === beside)?.folder ?? null)), [beside, byFolder]);

  const some = (ids: readonly string[]) => ids.flatMap((id) => byFolder.get(id) ?? []);
  /** Opens a menu for the projects: at the bar while some are picked, else at the row. */
  const ask = (kind: Asked["kind"], ids: readonly string[]) => {
    const projects = some(ids);
    if (projects.length === 0) return;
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
    peek,
    onPeek: (id) => {
      const s = id === null ? undefined : byFolder.get(id);
      if (s) usePeek.getState().open(s.path, "side");
      else usePeek.getState().close();
    },
    onOpen: (id: string, event: OpenEvent) => {
      const s = byFolder.get(id);
      if (s) openPageOf(s, howFrom(event));
    },
    onFold: (id, shut) => setFolded((was) => (shut ? [...was.filter((g) => g !== id), id] : was.filter((g) => g !== id))),
    onMenu: (id, at) => {
      const s = byFolder.get(id);
      if (s) actions.menu(s, at, null);
    },
    actions: { status: (ids) => ask("status", ids), date: (ids) => ask("date", ids), trash },
    textOf: (id) => byFolder.get(id)?.title ?? "",
  });

  const beforeOrAfter = (folder: string, target: string, after: boolean) => {
    if (order) moveProject(order, order.indexOf(folder), landing(order, order.indexOf(folder), target, after));
  };
  const groupOf = (id: string) => groups.find((g) => g.id === id || g.items.some((s) => s.folder === id))?.id;
  const allow = (folder: string, over: string, after: boolean): Drop | null => {
    const [from, to] = [groupOf(folder), groupOf(over)];
    if (from === undefined || to === undefined) return null;
    if (from !== to) return to === "group:other" || to === "group:only-archived" ? null : { kind: "into", group: to };
    const fits = order !== null && from !== "group:archived" && over !== folder && byFolder.has(over) && pinned.has(over) === pinned.has(folder);
    return fits ? { kind: "beside", folder: over, after } : null;
  };
  const drop = async (folder: string, to: Drop) => {
    if (to.kind === "beside") return beforeOrAfter(folder, to.folder, to.after);
    const s = byFolder.get(folder);
    if (!s) return;
    if (to.group === "group:archived") return void (await archiveProject(s, true));
    const status = statusOfGroup(to.group);
    if (s.archived && !(await archiveProject(s, false))) return;
    if (status && s.status !== status) await changeProjectState(pageOf(s), { status });
  };
  const startDrag = useRowDrag({ box, allow, drop: (folder, to) => void drop(folder, to) });

  /** The keys of this list alone. They run before the list's own. */
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const { current } = keys.state;
    if (current === null || !byFolder.has(current) || event.ctrlKey || event.metaKey || event.shiftKey || (event.target as HTMLElement).closest("button, input")) return;
    if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      const step = event.key === "ArrowUp" ? -1 : 1;
      const other = order && neighbour(groups, pinned, current, step);
      if (!other) return;
      beforeOrAfter(current, other, step === 1);
      requestAnimationFrame(() => keys.reveal(current));
    } else if (!event.altKey && event.key.toLowerCase() === "p" && usePrefs.getState().singleKeys) {
      event.preventDefault();
      if (!event.repeat) keys.subjects().forEach(togglePin);
    }
  };

  const row = useCallback(
    (id: string) => {
      const s = byFolder.get(id);
      return s ? <HubRow s={s} now={now} today={today} due={dues.get(id) ?? null} pinned={pinned.has(id)} actions={actions} /> : null;
    },
    [byFolder, now, today, dues, pinned, actions],
  );

  return (
    <div ref={box} className="kasten-hub-list" onKeyDown={onKeyDown} onPointerDown={startDrag}>
      <RowList label="Project list" keys={keys} still={still}>
        {rows.map((group, i) => {
          const { id, name } = groups[i]!;
          const mark = MARKS[id];
          return (
            <RowGroup key={id} id={id} name={name} mark={mark ? <StatusMark status={mark} label="" /> : <Icon name="archive" className="size-3.5" />}>
              <RowWindow ids={group.items}>{row}</RowWindow>
            </RowGroup>
          );
        })}
      </RowList>
      <Bar keys={keys} total={rows.reduce((sum, g) => sum + (g.folded ? 0 : g.items.length), 0)} onAsk={ask} onTrash={trash} />
      {asked && <HubMenus asked={asked} onAsk={setAsked} onClose={() => setAsked(null)} />}
      {trashing && <TrashMany projects={trashing} onClose={() => setTrashing(null)} onDone={keys.clear} />}
    </div>
  );
}

/** `total`: the projects in sight, which are all that "Pick all" picks. */
function Bar({ keys, total, onAsk, onTrash }: { keys: ListKeys; total: number; onAsk(kind: Asked["kind"], ids: readonly string[]): void; onTrash(ids: readonly string[]): void }) {
  const count = useListState(keys, (s) => s.picked.size);
  return (
    <PickBar label="Picked projects" count={count} total={total} onPickAll={keys.pickAll} onClear={keys.clear}>
      <PickAction label="Status" keys="S" onPress={() => onAsk("status", keys.subjects())} />
      <PickAction label="Review day" keys="D" onPress={() => onAsk("date", keys.subjects())} />
      <PickAction label="Pin" keys="P" onPress={() => keys.subjects().forEach(togglePin)} />
      <PickDivider />
      <PickAction label="Trash" keys="Del" danger onPress={() => onTrash(keys.subjects())} />
    </PickBar>
  );
}

/** The question before several projects go: what each takes along. They go one by one, with one notice and one Undo. */
function TrashMany({ projects, onClose, onDone }: { projects: readonly ProjectSummary[]; onClose(): void; onDone(): void }) {
  const [busy, setBusy] = useState(false);
  const paths = projects.map((s) => s.path);
  const go = async () => {
    const ws = useWorkspace.getState();
    if (!ws.client) return;
    setBusy(true);
    try {
      const done = await trashAll(
        {
          client: ws.client,
          notes: () => useWorkspace.getState().notes,
          noteChanged: ws.noteChanged,
          refresh: ws.refresh,
          move: (path, project) => ws.move(path, project, true),
          trash: (path) => ws.trash(path, true),
          noun: "project",
        },
        paths,
      );
      announce(done, ws.toast);
      onDone();
    } catch (err) {
      ws.toast(err instanceof Error ? err.message : String(err), "failed");
    }
    onClose();
  };
  return (
    <ConfirmDialog title={`Move ${projects.length} projects to the trash?`} confirm="Move to trash" danger alert busy={busy} onConfirm={() => void go()} onClose={onClose}>
      <ProjectsTake paths={paths} />
      <p>They stay whole there: Undo, or Restore in Trash, puts everything back.</p>
    </ConfirmDialog>
  );
}
