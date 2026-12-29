// Tasks: every to-do in the vault and every page tagged #task, in one list
// with the chosen one beside it. Its tabs say which; how "All" is grouped,
// the board and the filters are remembered in this window.

import "../dashboard/dashboard.css";
import "./tasks.css";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { addDays } from "../../lib/dates";
import { DAY_WORD_LABELS } from "../../lib/day-words";
import { useToday } from "../../lib/use-today";
import { Menu } from "../../shell/Menu";
import { EmptyState } from "../../ui/States";
import { FilterButton, FilterChips, type FilterDef } from "../../ui/FilterChips";
import { lineIcon } from "../../ui/glyph";
import { Icon } from "../../ui/Icon";
import { SearchField } from "../../ui/SearchField";
import { Tabs } from "../../ui/Tabs";
import { useListField, useListKeys } from "../../ui/useListKeys";
import { ViewFrame } from "../../ui/ViewFrame";
import { Wait } from "../../ui/Wait";
import { useTaskList } from "../dashboard/task-rows";
import { openTodo } from "../dashboard/todo-actions";
import { schemaOf } from "../panel/properties/schemas";
import { useTags } from "../tags/store";
import { useFlags } from "../workspace/flags";
import { titleOf } from "../workspace/names";
import { loadNotePage } from "../workspace/page/LazyNotePage";
import { usePlaceState } from "../workspace/place-state";
import { usePrefs } from "../workspace/prefs";
import { howFromView, useWorkspace } from "../workspace/store";
import { projects } from "../workspace/tree";
import { setDay, tick } from "./act";
import { addToOf, type AddTo } from "./add";
import { AddTask } from "./AddTask";
import { listEntries, statusOptions, TASK_TAG, type TaskEntry } from "./entries";
import { ALL_TASKS, DUE_WORDS, filterTasks, GROUPINGS, groupTasks, LATE, placesOf, readDue, readSaved, TASK_TABS, toSave, type Grouping, type SavedView, type TaskFilter, type TaskGroup, type TaskTab } from "./filters";
import { TaskBoard } from "./TaskBoard";
import { TaskList, type Wanted } from "./TaskList";
import { TaskPeek } from "./TaskPeek";
import { TaskPicks, useTaskActions } from "./useTaskActions";

const KEY = "kasten.tasks.view";
/** A ticked page keeps its place this long, as a ticked to-do does. */
const HELD_MS = 900;

function load(): SavedView {
  try {
    return readSaved(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    return readSaved(null);
  }
}

const DUE = [...DUE_WORDS.map((value) => ({ value: value as string, label: DAY_WORD_LABELS[value] })), { value: "none", label: "No day" }];

/** How each tab gathers its tasks; "All" has the grouping chosen for it. */
const groupingOf = (tab: TaskTab, by: Grouping): Grouping => (tab === "all" ? by : tab === "projects" ? "project" : "day");

const EMPTY: Record<TaskTab, string> = {
  today: "Nothing is due today",
  upcoming: "Nothing is planned after today",
  all: "Nothing to do",
  projects: "Nothing to do",
  done: "What you tick shows here",
};

export function Tasks() {
  const [saved, setSaved] = usePlaceState("tasks", load);
  const { tab, by: chosen, board } = saved;
  const [text, setText] = usePlaceState("words", "");
  const [finding, setFinding] = usePlaceState("finding", false);
  const [peek, setPeek] = usePlaceState<string | null>("peek", null);
  const [wanted, setWanted] = useState<Wanted | null>(null);
  const [held, setHeld] = useState<ReadonlySet<string>>(() => new Set());
  const scroller = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const change = (patch: Partial<Omit<SavedView, "filter">> & { filter?: Partial<TaskFilter> }) =>
    setSaved((was) => {
      const next = { ...was, ...patch, filter: { ...was.filter, ...patch.filter } };
      try {
        localStorage.setItem(KEY, JSON.stringify(toSave(next)));
      } catch {
        // The usual view next time.
      }
      return next;
    });

  const rows = useTaskList();
  const notes = useWorkspace((s) => s.notes);
  const today = useToday();
  const weekStart = usePrefs((s) => s.weekStart);
  const schemas = useTags((s) => s.schemas);
  useEffect(() => {
    if (useTags.getState().schemas === null) void useTags.getState().load();
  }, []);
  const options = useMemo(() => statusOptions(schemaOf(schemas, TASK_TAG) ?? null), [schemas]);
  const named = useMemo(() => projects(notes).flatMap((p) => (p.project ? [{ folder: p.project, title: titleOf(p) }] : [])), [notes]);
  const titles = useMemo(() => new Map(named.map((p) => [p.folder, p.title])), [named]);
  const places = useMemo(() => placesOf(named), [named]);
  // A place saved and since gone (a project deleted or renamed) shows
  // everything; the saved choice comes back with it.
  const known = places.some((p) => p.value === saved.filter.where);
  const filter = useMemo(() => ({ ...saved.filter, where: known ? saved.filter.where : "all", text }), [known, saved.filter, text]);

  const listed = useMemo(() => listEntries(rows ?? [], notes), [rows, notes]);
  // One ticked a moment ago stays where it is until the ticking pauses.
  const entries = useMemo(() => (held.size === 0 ? listed : listed.map((entry) => (entry.note && held.has(entry.id) ? { ...entry, done: false } : entry))), [listed, held]);
  const byId = useMemo(() => new Map(entries.map((entry) => [entry.id, entry])), [entries]);
  const by = groupingOf(tab, chosen);
  const groups = useMemo(() => {
    const list = groupTasks(filterTasks(entries, tab, filter, today, weekStart), by, today, (folder) => titles.get(folder) ?? folder, tab === "done");
    // Today is always there to type into.
    const bare: TaskGroup = { key: today, label: "Today", tone: "today", day: today, items: [] };
    return tab === "today" && list.length > 0 && !list.some((group) => group.key === today) ? [...list, bare] : list;
  }, [entries, tab, filter, today, weekStart, by, titles]);
  const flags = useFlags((s) => s.on);
  const flagOf = useCallback((group: string) => `tasks:${by}:${group}`, [by]);
  const folded = useMemo(() => new Set(groups.filter((group) => flags.includes(flagOf(group.key))).map((group) => group.key)), [groups, flags, flagOf]);
  const ids = useMemo(() => new Map(groups.map((group) => [group.key, group.items.map((entry) => entry.id)])), [groups]);
  const shape = useMemo(() => (by === "none" ? (ids.get("") ?? []) : groups.map((group) => ({ id: group.key, items: ids.get(group.key)!, folded: folded.has(group.key) }))), [by, groups, ids, folded]);
  const order = useMemo(() => [...ids.values()].flat(), [ids]);
  const adds = useMemo(() => {
    const to = new Map<string, AddTo>();
    if (tab !== "done") for (const group of groups) {
      const target = addToOf(group, filter.where, options);
      if (target) to.set(group.key, target);
    }
    return to;
  }, [tab, groups, filter.where, options]);

  const latest = useRef(byId);
  useEffect(() => {
    latest.current = byId;
  }, [byId]);
  const onTick = useCallback((which: string[]) => {
    const those = which.flatMap((id) => latest.current.get(id) ?? []);
    const pages = those.filter((entry) => entry.note && !entry.done).map((entry) => entry.id);
    if (pages.length > 0) setHeld((was) => new Set([...was, ...pages]));
    void tick(those);
  }, []);
  useEffect(() => {
    if (held.size === 0) return;
    const timer = setTimeout(() => setHeld(new Set()), HELD_MS);
    return () => clearTimeout(timer);
  }, [held]);

  const tasks = useTaskActions({ entries: byId, options, today, onTick });
  const startNew = (near: string | null) => {
    if (board) return change({ board: false });
    if (tab === "done") change({ tab: "today" });
    const home = near === null ? undefined : groups.find((group) => group.key === near || ids.get(group.key)!.includes(near));
    const group = [home, ...groups].find((g) => g && adds.has(g.key) && (g === home || !folded.has(g.key)));
    if (group && folded.has(group.key)) useFlags.getState().toggle(flagOf(group.key), false);
    setWanted((was) => ({ group: group?.key ?? "", n: (was?.n ?? 0) + 1 }));
  };
  const onHere = useCallback((group: string) => setWanted((was) => (was?.group === group && was.here ? was : { group, n: was?.n ?? 0, here: true })), []);
  const find = () => {
    setFinding(true);
    requestAnimationFrame(() => field.current?.focus());
  };
  const keys = useListKeys({
    rows: shape,
    main: true,
    pickable: true,
    onOpen: (id, event) => {
      const entry = byId.get(id);
      const how = howFromView(event as MouseEvent);
      if (entry?.row) openTodo(entry.row, how);
      else if (entry) useWorkspace.getState().openPath(entry.path, how);
    },
    onPeek: setPeek,
    peek,
    onTick,
    onNew: startNew,
    onFilter: find,
    onFold: by === "none" ? undefined : (group, shut) => useFlags.getState().toggle(flagOf(group), shut),
    actions: tasks.actions,
    onMenu: tasks.menuAt,
    textOf: (id) => byId.get(id)?.name ?? "",
    prefetch: () => loadNotePage(),
  });
  useEffect(() => {
    tasks.list.current = keys;
  }, [tasks.list, keys]);
  const onLeave = useCallback(
    (back: boolean) => {
      setWanted((was) => ({ group: "\n", n: was?.n ?? 0, here: true }));
      if (back) keys.focus();
    },
    [keys],
  );
  const listField = useListField(keys, "grid");

  const projectOf = useCallback((where: string) => (where.startsWith("project:") ? (titles.get(where.slice("project:".length)) ?? where.slice("project:".length)) : null), [titles]);
  const beside = peek !== null && !board ? (byId.get(peek) ?? null) : null;
  const at = beside ? order.indexOf(beside.id) : -1;
  const step = (way: 1 | -1) => {
    const next = order[at + way];
    if (next === undefined) return;
    keys.goTo(next, false);
    setPeek(next);
  };
  const late = groups.find((group) => group.key === LATE)?.items ?? [];

  const filters: FilterDef[] = [
    {
      id: "where",
      label: "Where",
      icon: "folder",
      list: true,
      value: filter.where === "all" ? null : (places.find((p) => p.value === filter.where)?.label ?? null),
      chosen: filter.where === "all" ? null : filter.where,
      options: places.filter((p) => p.value !== "all" && !(board && p.value === "journal")).map((p) => ({ ...p, icon: lineIcon(p.value.startsWith("project:") ? "folder" : p.value === "journal" ? "journal" : "page") })),
      onPick: (where) => change({ filter: { where } }),
      onClear: () => change({ filter: { where: "all" } }),
    },
    ...(board
      ? []
      : [
          {
            id: "due",
            label: "Day",
            icon: "calendar" as const,
            value: filter.due === "any" ? null : (DUE.find((d) => d.value === filter.due)?.label ?? null),
            chosen: filter.due === "any" ? null : filter.due,
            options: DUE,
            onPick: (due: string) => change({ filter: { due: readDue(due) } }),
            onClear: () => change({ filter: { due: "any" } }),
          },
        ]),
    ...(board || tab !== "all"
      ? []
      : [
          {
            id: "done",
            label: "Done ones",
            icon: "check" as const,
            value: filter.status === "all" ? "With done ones" : null,
            options: [{ value: "all", label: "With done ones" }],
            onPick: () => change({ filter: { status: "all" } }),
            onClear: () => change({ filter: { status: "open" } }),
          },
        ]),
  ];
  const narrowed = filters.some((f) => f.value !== null) || text.trim() !== "";
  const clearAll = () => {
    setText("");
    change({ filter: { where: "all", due: "any", status: ALL_TASKS.status } });
  };
  const open = useMemo(() => entries.reduce((n, entry) => n + (entry.done ? 0 : 1), 0), [entries]);
  /** Where a new one goes while there is no group to type it in. */
  const loose: AddTo = { ...(filter.where.startsWith("project:") ? { project: filter.where.slice("project:".length) } : {}), ...(tab === "today" ? { day: today } : tab === "upcoming" ? { day: addDays(today, 1) } : {}) };

  return (
    <ViewFrame title="Tasks" width="full" className="kasten-tasks" count={rows ? open : undefined} actions={[{ id: "new", label: "New", icon: "plus", keys: "C", text: true, onSelect: () => startNew(keys.state.current) }]}>
      <div className="ui-tabrow kasten-tasks-bar">
        <Tabs label="Which tasks" value={tab} tabs={TASK_TABS} onChange={(next) => change({ tab: next, board: false })} />
        <span className="flex-1" />
        <FilterButton filters={filters} />
        <Menu
          label="Display"
          buttonClass="ui-icon-btn"
          items={[
            { heading: "Group by" },
            ...GROUPINGS.map((g) => ({ label: g.label, checked: !board && tab === "all" && chosen === g.value, onSelect: () => change({ tab: "all", by: g.value, board: false }) })),
            "divider",
            { label: "Task pages as a board", icon: <Icon name="kanban" className="size-4" />, checked: board, onSelect: () => change({ board: !board }) },
          ]}
        >
          <Icon name="sliders" />
        </Menu>
      </div>
      {(finding || narrowed) && (
        <div className="kasten-tasks-filters">
          {(finding || text !== "") && (
            <SearchField
              value={text}
              onChange={setText}
              placeholder="Find a task"
              size="sm"
              field={field}
              input={{
                ...(board ? {} : listField),
                onBlur: () => !text && setFinding(false),
                onKeyDown: (event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    setFinding(false);
                    keys.focus();
                  } else if (!board) listField.onKeyDown(event);
                },
              }}
            />
          )}
          <FilterChips filters={filters} onClearAll={clearAll} />
        </div>
      )}
      <div className="kasten-tasks-split">
        <div ref={scroller} className="kasten-tasks-scroll" data-scroll-list="" data-keep-scroll="tasks">
          {board ? (
            <div className="kasten-tasks-board">
              <TaskBoard where={filter.where === "journal" ? "all" : filter.where} text={text} />
            </div>
          ) : rows === null ? (
            <Wait view label="Gathering tasks" />
          ) : groups.length === 0 ? (
            <>
              {tab !== "done" && <AddTask name="" to={loose} today={today} wanted={wanted?.group === "" && !wanted.here ? wanted.n : 0} onHere={() => onHere("")} onLeave={(back) => back && (document.activeElement as HTMLElement | null)?.blur()} />}
              {narrowed ? <EmptyState title="No task matches" action={{ label: "Clear filters", run: clearAll }} /> : <EmptyState icon="tasks" title={EMPTY[tab]} text={tab === "all" ? "Type [] and a space on any page to add a to-do, or type one here." : undefined} />}
            </>
          ) : (
            <TaskList
              keys={keys}
              scroller={scroller}
              groups={groups}
              ids={ids}
              folded={folded}
              adds={adds}
              entries={byId}
              by={by}
              today={today}
              still={text !== ""}
              wanted={wanted}
              projectOf={projectOf}
              onTick={onTick}
              onNew={startNew}
              onHere={onHere}
              onLeave={onLeave}
              onToday={() => void setDay(late, today)}
            />
          )}
        </div>
        {beside && (
          <TaskPeek
            entry={beside}
            place={at + 1}
            of={order.length}
            where={projectOf(beside.where) ?? (beside.row ? beside.page : "Pages")}
            onClose={() => {
              setPeek(null);
              keys.focus();
            }}
            onStep={step}
            onStatus={(spot) => tasks.actions.status([beside.id], spot)}
            onDay={(day) => void setDay([beside], day)}
            onMenu={(spot) => tasks.menuAt(beside.id, spot)}
          />
        )}
        {!board && <TaskPicks keys={keys} total={order.length} tasks={tasks} />}
      </div>
      {tasks.panels}
    </ViewFrame>
  );
}

export type { TaskEntry };
