// The Tasks tab of a project: its task pages and the to-do lines of its pages
// in one list, by status, day or page. A new one is typed in the line that the
// "+" of its group opens: a to-do on the project's page, or under "In progress"
// a page tagged #task, since a line in a page is only open or done.

import "./project-tasks.css";

import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";

import { nearDay } from "../../../lib/dates";
import { useToday } from "../../../lib/use-today";
import type { NoteMeta, TagSchema } from "../../../lib/vault/types";
import { openMenuHandlers } from "../../../shell/open-menu";
import { PointMenu } from "../../../shell/PointMenu";
import { selectEntry } from "../../../shell/select-entry";
import { ConfirmDialog } from "../../../ui/ConfirmDialog";
import { Row } from "../../../ui/Row";
import { RowGroup } from "../../../ui/RowGroup";
import { RowList } from "../../../ui/RowList";
import { RowMore } from "../../../ui/RowMore";
import { RowWindow } from "../../../ui/RowWindow";
import { SearchField } from "../../../ui/SearchField";
import { Segmented } from "../../../ui/Segmented";
import { EmptyState } from "../../../ui/States";
import { StatusButton, StatusMark } from "../../../ui/StatusMark";
import { useListField, useListKeys, useListState, type ListGroup, type ListKeys, type OpenEvent } from "../../../ui/useListKeys";
import { Wait } from "../../../ui/Wait";
import { asksBeforeTrash } from "../../library/bulk";
import { schemaOf, swatch } from "../../panel/properties/schemas";
import { usePeek } from "../../peek/store";
import { notesWith } from "../../tags/model";
import { useTags } from "../../tags/store";
import { titleOf } from "../../workspace/names";
import { usePlaceState } from "../../workspace/place-state";
import { howFromView, useWorkspace } from "../../workspace/store";
import { hasUnsent } from "../../workspace/unsent";
import { addTask, moveTasks, setDay, setStatus, tagTasks, tick, trashTasks } from "./actions";
import { useProjectLines } from "./lines";
import { openTodo } from "../../dashboard/todo-actions";
import { findItems, groupItems, GROUPINGS, lineItems, noteItem, readPrefs, TASK_TAG, taskKeys, type ItemGroup, type TaskItem, type TasksPrefs } from "./model";
import { NewTask } from "./NewTask";
import { statusItems, taskItems } from "./row-menu";
import { TasksBar, type BarMenu } from "./TasksBar";

/** Rows of a group inside a page, before "Show more". */
const IN_PAGE = 8;

const openItem = (item: TaskItem, event: OpenEvent) => {
  const how = howFromView(event as Parameters<typeof howFromView>[0]);
  if (item.line) openTodo(item.line, how);
  else useWorkspace.getState().openPath(item.path, how);
};

function usePrefsOf(folder: string): [TasksPrefs, (patch: Partial<TasksPrefs>) => void] {
  const key = `kasten.project-tasks.${folder}`;
  const [prefs, setPrefs] = useState<TasksPrefs>(() => {
    try {
      return readPrefs(localStorage.getItem(key));
    } catch {
      return readPrefs(null);
    }
  });
  const change = useCallback(
    (patch: Partial<TasksPrefs>) =>
      setPrefs((was) => {
        const next = { ...was, ...patch };
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          // The usual groups next time.
        }
        return next;
      }),
    [key],
  );
  return [prefs, change];
}

interface TaskRowProps {
  item: TaskItem;
  today: string;
  /** Its page is not the group's name already. */
  showPage: boolean;
  dot: string | undefined;
  onMark(id: string): void;
}

const TaskRow = memo(function TaskRow({ item, today, showPage, dot, onMark }: TaskRowProps) {
  const over = item.status === "done" || item.status === "dropped";
  const late = !over && item.due !== null && item.due < today;
  return (
    <Row
      id={item.id}
      title={item.title}
      done={over}
      mark={<StatusButton status={item.status} does={item.line ? (item.status === "done" ? "Open it again" : "Mark done") : "Change the status"} onPress={() => onMark(item.id)} />}
      facts={[
        item.tag && (
          <span key="tag" className="kasten-ptasks-tag" style={dot ? ({ "--tag-dot": dot } as CSSProperties) : undefined}>
            {item.tag}
          </span>
        ),
        showPage && item.from && item.line && (
          <button key="page" type="button" tabIndex={-1} className="kasten-ptasks-page" title={`Open ${item.from}`} onClick={(event) => useWorkspace.getState().openPath(item.path, howFromView(event))} {...openMenuHandlers(item.path)}>
            {item.from}
          </button>
        ),
        item.due && (
          <time key="date" dateTime={item.due} className={late ? "kasten-ptasks-late" : undefined}>
            {`${late ? "Late, " : ""}${nearDay(item.due, today)}${item.at ? ` ${item.at}` : ""}`}
          </time>
        ),
      ]}
      actions={<RowMore id={item.id} title={item.title} />}
    />
  );
});

/** `inPage`: it stands as a block inside a page. */
export function ProjectTasks({ project, inPage = false }: { project: NoteMeta; inPage?: boolean }) {
  const folder = project.project ?? "";
  const today = useToday();
  const notes = useWorkspace((s) => s.notes);
  const schemas = useTags((s) => s.schemas);
  useEffect(() => {
    if (useTags.getState().schemas === null) void useTags.getState().load();
  }, []);
  const schema: TagSchema | null = schemaOf(schemas, TASK_TAG) ?? null;
  const taskProps = useMemo(() => taskKeys(schema), [schema]);
  const lines = useProjectLines(folder);
  const [prefs, change] = usePrefsOf(folder);
  const [text, setText] = usePlaceState(inPage ? `tasks ${folder} text in page` : "tasks text", "");
  /** The groups drawn whole inside a page. */
  const [whole, setWhole] = useState<readonly string[]>([]);
  /** An empty list that is being written in. */
  const [starting, setStarting] = useState(false);
  /** The group whose line to type in is open. */
  const [line, setLine] = useState<string | null>(null);
  const wordsOf = (group: string) => `project task ${folder} ${group}`;

  const items = useMemo(() => {
    const pages = notesWith(notes, TASK_TAG).filter((n) => n.project === folder && n.kind !== "project");
    return [...pages.map((n) => noteItem(n, taskProps)), ...lineItems([...lines.open, ...lines.done])];
  }, [notes, folder, taskProps, lines]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const home = useMemo(() => ({ path: project.path, title: titleOf(project) }), [project]);
  const groups = useMemo(() => {
    const found = groupItems(findItems(items, text), prefs.by, today, home);
    return text.trim() ? found.filter((g) => g.items.length > 0) : found;
  }, [items, text, prefs.by, today, home]);
  const drawn = useCallback((g: ItemGroup) => (inPage && !whole.includes(g.id) ? g.items.slice(0, IN_PAGE) : g.items).map((i) => i.id), [inPage, whole]);
  const rows = useMemo<ListGroup[]>(() => groups.map((g) => ({ id: g.id, items: drawn(g), folded: prefs.folded.includes(g.id) })), [groups, drawn, prefs.folded]);

  const root = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState<BarMenu | null>(null);
  const [asking, setAsking] = useState<TaskItem[] | null>(null);
  const [statusAt, setStatusAt] = useState<{ ids: string[]; x: number; y: number } | null>(null);
  const [menuAt, setMenuAt] = useState<{ id: string; x: number; y: number } | null>(null);

  const shown = usePeek((s) => (s.peek?.mode === "side" ? s.peek.path : null));
  const [beside, setBeside] = useState<string | null>(null);
  const peek = beside !== null && shown !== null && byId.get(beside)?.path === shown ? beside : null;

  const some = (ids: readonly string[]) => ids.flatMap((id) => byId.get(id) ?? []);
  const writeIn = (group: string) => {
    setLine(group);
    if (prefs.folded.includes(group)) change({ folded: prefs.folded.filter((id) => id !== group) });
    requestAnimationFrame(() => root.current?.querySelector<HTMLInputElement>(`[data-new-in="${CSS.escape(group)}"]`)?.focus());
  };
  const askStatus = (ids: string[]) => {
    const box = document.getElementById(keys.domId(ids[0]!))?.getBoundingClientRect();
    if (box) setStatusAt({ ids, x: box.left + 24, y: box.bottom });
  };
  /** A bar action from a key: with nothing picked it is for the current row, which is picked for it. */
  const act = (next: BarMenu) => (ids: string[]) => {
    if (next !== "date" && !some(ids).some((i) => i.note)) return useWorkspace.getState().toast(`Only task pages can be ${next === "move" ? "moved" : "tagged"}. A to-do belongs to its page.`);
    if (keys.state.picked.size === 0 && ids[0] !== undefined) keys.pick(ids[0]);
    setMenu(next);
  };
  const trash = (ids: readonly string[]) => {
    const pages = some(ids).filter((i) => i.note);
    if (pages.length === 0) return useWorkspace.getState().toast("A to-do belongs to its page. Open the page to take it out.");
    if (asksBeforeTrash(pages.map((i) => i.path))) setAsking(pages);
    else void trashTasks(pages);
  };

  const keys = useListKeys({
    rows,
    main: !inPage,
    pickable: true,
    onOpen: (id, event) => {
      const item = byId.get(id);
      if (item) openItem(item, event);
    },
    onPeek: (id) => {
      setBeside(id);
      const item = id === null ? undefined : byId.get(id);
      if (item) usePeek.getState().open(item.path, "side");
      else usePeek.getState().close();
    },
    peek,
    onTick: (ids) => void tick(some(ids), taskProps),
    onNew: (near) => {
      // The rows to type in are away while the list is filtered.
      if (text.trim()) {
        setText("");
        return writeIn(groupItems([], prefs.by, today, home)[0]!.id);
      }
      const at = groups.find((g) => g.id === near || g.items.some((i) => i.id === near));
      const into = at?.add ? at : groups.find((g) => g.id === "status:todo" && g.add) ?? groups.find((g) => g.add);
      if (into) writeIn(into.id);
    },
    onFilter: () => field.current?.focus(),
    onMenu: (id, at) => setMenuAt({ id, ...at }),
    onFold: (id, folded) => change({ folded: folded ? [...prefs.folded, id] : prefs.folded.filter((f) => f !== id) }),
    actions: {
      status: (ids) => (keys.state.picked.size > 0 ? setMenu("status") : askStatus(ids)),
      date: act("date"),
      move: act("move"),
      tag: act("tag"),
      trash,
    },
    textOf: (id) => byId.get(id)?.title ?? "",
  });

  const latest = useRef({ byId, groups, taskProps, askStatus, writeIn });
  latest.current = { byId, groups, taskProps, askStatus, writeIn };
  const onMark = useCallback((id: string) => {
    const item = latest.current.byId.get(id);
    if (item?.line) void tick([item], latest.current.taskProps);
    else latest.current.askStatus([id]);
  }, []);
  const onAdd = useCallback(
    async (group: string, title: string) => {
      const into = latest.current.groups.find((g) => g.id === group)?.add;
      return into ? addTask(title, into, folder, latest.current.taskProps) : false;
    },
    [folder],
  );
  const onNew = useCallback((group: string) => latest.current.writeIn(group), []);
  // Read by every row: made again only when a tag's colour can have changed.
  const dots = useMemo(() => new Map((schemas ?? []).map((s) => [s.name.toLowerCase(), swatch(s.color)?.fg])), [schemas]);

  if (lines.loading && items.length === 0) return <Wait label="Gathering the tasks" />;
  if (items.length === 0 && !starting) {
    return (
      <EmptyState
        icon="tasks"
        title="No tasks in this project yet"
        action={{
          main: true,
          label: "Add a task",
          run: () => {
            setStarting(true);
            writeIn(groups.find((g) => g.add)?.id ?? "status:todo");
          },
        }}
      />
    );
  }
  const open = items.filter((i) => i.filed !== "done" && i.filed !== "dropped").length;
  const asked = menuAt ? byId.get(menuAt.id) : undefined;
  return (
    <div ref={root} className={`kasten-ptasks${inPage ? " is-in-page" : ""}`}>
      {!inPage && (
        <div className="kasten-ptasks-bar">
          <TaskField keys={keys} text={text} onText={setText} field={field} />
          <span>{open.toLocaleString()} open</span>
          <span className="flex-1" />
          <Segmented label="Group by" value={prefs.by} choices={GROUPINGS} onChange={(by) => change({ by })} />
        </div>
      )}
      <RowList label={`Tasks of ${home.title}`} keys={keys} still={text.trim() !== ""}>
        {groups.map((g) => {
          const ids = drawn(g);
          const row = (id: string) => {
            const item = byId.get(id);
            return item ? <TaskRow key={id} item={item} today={today} showPage={prefs.by !== "page" || g.status !== undefined} dot={item.tag ? dots.get(item.tag.toLowerCase()) : undefined} onMark={onMark} /> : null;
          };
          return (
            <RowGroup key={g.id} id={g.id} name={g.name} count={g.items.length} mark={g.status && <StatusMark status={g.status} label="" />} onNew={g.add && !text.trim() ? onNew : undefined} newLabel="New task">
              {inPage ? ids.map(row) : <RowWindow ids={ids}>{row}</RowWindow>}
              {ids.length < g.items.length && (
                <button type="button" className="kasten-ptasks-more" onClick={() => setWhole((all) => [...all, g.id])}>
                  Show {(g.items.length - ids.length).toLocaleString()} more
                </button>
              )}
              {g.add && !text.trim() && (line === g.id || hasUnsent(wordsOf(g.id))) && <NewTask group={g.id} name={g.name} words={wordsOf(g.id)} onAdd={onAdd} onHere={setLine} onLeave={() => setLine((at) => (at === g.id ? null : at))} />}
            </RowGroup>
          );
        })}
      </RowList>
      {groups.length === 0 && <EmptyState title="No task matches" action={{ label: "Clear search", run: () => setText("") }} />}
      <PickedTasks keys={keys} items={byId}>
        {(picked) => (
          <TasksBar
            picked={picked}
            place={inPage ? "under" : "foot"}
            total={rows.reduce((n, g) => n + (g.folded ? 0 : g.items.length), 0)}
            folder={folder}
            keys={taskProps}
            menu={menu}
            onMenu={setMenu}
            onPickAll={keys.pickAll}
            onClear={() => {
              setMenu(null);
              keys.clear();
            }}
            onStatus={(status) => {
              setMenu(null);
              void setStatus(picked, status, taskProps);
              keys.clear();
            }}
            onDay={(day, said) => {
              setMenu(null);
              void setDay(picked, day, said, taskProps);
              keys.clear();
            }}
            onMove={(to, where) => {
              setMenu(null);
              void moveTasks(picked, to, where);
            }}
            onTag={(tag) => {
              setMenu(null);
              void tagTasks(picked, tag);
              keys.clear();
            }}
            onTrash={() => trash(picked.map((i) => i.id))}
          />
        )}
      </PickedTasks>
      {statusAt && (
        <PointMenu x={statusAt.x} y={statusAt.y} label="Status" onClose={() => setStatusAt(null)} items={statusItems(some(statusAt.ids), taskProps)} />
      )}
      {menuAt && asked && (
        <PointMenu
          x={menuAt.x}
          y={menuAt.y}
          label={`More for ${asked.title}`}
          onClose={() => setMenuAt(null)}
          items={taskItems(asked, taskProps, today, {
            select: selectEntry(keys, asked.id),
            onDay: () => act("date")([asked.id]),
            onMove: () => act("move")([asked.id]),
            onTag: () => act("tag")([asked.id]),
            onTrash: () => trash([asked.id]),
          })}
        />
      )}
      {asking && (
        <ConfirmDialog
          title={`Move ${asking.length.toLocaleString()} task pages to the trash?`}
          confirm="Move to Trash"
          danger
          alert
          onConfirm={() => {
            setAsking(null);
            void trashTasks(asking);
          }}
          onClose={() => setAsking(null)}
        >
          <p>Each one can come back from Trash.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function TaskField({ keys, text, onText, field }: { keys: ListKeys; text: string; onText(text: string): void; field: RefObject<HTMLInputElement | null> }) {
  return <SearchField value={text} onChange={onText} placeholder="Find a task" main field={field} input={useListField(keys, "grid")} />;
}

/** Draws again as rows are picked, so the list does not. */
function PickedTasks({ keys, items, children }: { keys: ListKeys; items: ReadonlyMap<string, TaskItem>; children(picked: TaskItem[]): React.ReactNode }) {
  const picked = useListState(keys, (s) => s.picked);
  return children([...picked].flatMap((id) => items.get(id) ?? []));
}
