// The keys S, D, M, T, Del and Ctrl+K, the bar for what is picked, and the
// small panels they open: one set for the list, the bar and the page beside.

import { useRef, useState } from "react";

import { addDays, dateOf } from "../../lib/dates";
import { PointMenu } from "../../shell/PointMenu";
import type { MenuEntry } from "../../shell/menu-types";
import { copyLink, openItems } from "../../shell/open-menu/items";
import { selectEntry } from "../../shell/select-entry";
import { ConfirmDialog } from "../../ui/ConfirmDialog";
import { DateField } from "../../ui/DateField";
import { lineIcon } from "../../ui/glyph";
import { Icon } from "../../ui/Icon";
import { PickAction, PickBar } from "../../ui/PickBar";
import { StatusMark } from "../../ui/StatusMark";
import { useListState, type ListKeys } from "../../ui/useListKeys";
import { addTag, asksBeforeTrash, cleanTag, counted, moveTo, trashAll } from "../library/bulk";
import { Picker } from "../library/Picker";
import { iconOf, titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { projects, tagCounts } from "../workspace/tree";
import { pagesAmong, runOnPages, setDay, setStatus } from "./act";
import { isOver, statusOf, type TaskEntry } from "./entries";

export type At = { x: number; y: number };
type Panel = { kind: "status" | "day" | "menu"; ids: string[]; at: At } | { kind: "move" | "tag"; paths: string[]; ids: string[] } | { kind: "trash"; paths: string[] } | null;

interface Options {
  entries: ReadonlyMap<string, TaskEntry>;
  /** The statuses a task page can have. */
  options: readonly string[];
  today: string;
  onTick(ids: string[]): void;
}

export function useTaskActions({ entries, options, today, onTick }: Options) {
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const list = useRef<ListKeys | null>(null);
  const of = (ids: readonly string[]) => ids.flatMap((id) => entries.get(id) ?? []);
  /** Beside the row, or above the bar when several are picked. */
  const place = (ids: readonly string[]): At => {
    const keys = list.current;
    const bar = (keys?.state.picked.size ?? 0) > 0 ? document.querySelector('[aria-label="Picked tasks"]') : null;
    const row = keys && document.getElementById(keys.domId(keys.state.current ?? ids[0] ?? ""));
    const box = (bar ?? row ?? keys?.el)?.getBoundingClientRect();
    return box ? { x: box.left + (bar ? 0 : 40), y: bar ? box.top - 8 : box.bottom } : { x: 80, y: 80 };
  };
  const close = () => {
    setPanel(null);
    list.current?.focus();
  };
  const openAt = (kind: "status" | "day" | "menu") => (ids: string[], at?: At) => setPanel({ kind, ids, at: at ?? place(ids) });
  const forPages = (kind: "move" | "tag", what: string) => (ids: string[]) => {
    const paths = pagesAmong(of(ids), what);
    if (paths.length === 0) return;
    // The choices stand in the bar, which is there for what is picked.
    const keys = list.current;
    if (keys && keys.state.picked.size === 0) for (const id of ids) keys.pick(id);
    setPanel({ kind, paths, ids });
  };
  const trash = (paths: string[]) => void runOnPages((deps) => trashAll(deps, paths), setBusy, "Trashing").then((ok) => ok && list.current?.clear());
  const actions = {
    status: openAt("status"),
    date: openAt("day"),
    move: forPages("move", "moved"),
    tag: forPages("tag", "tagged"),
    trash: (ids: string[]) => {
      const paths = pagesAmong(of(ids), "trashed");
      if (paths.length === 0) return;
      if (asksBeforeTrash(paths)) setPanel({ kind: "trash", paths });
      else trash(paths);
    },
    all: openAt("menu"),
  };

  const statuses = (picked: readonly TaskEntry[]): MenuEntry[] =>
    (picked.some((entry) => entry.note) ? options : ["To do", "Done"]).map((option) => ({
      label: option,
      icon: <StatusMark status={statusOf(option)} label="" />,
      checked: picked.every((entry) => (entry.note && typeof entry.note.props.status === "string" ? entry.note.props.status === option : isOver(entry.status) === isOver(statusOf(option)) && statusOf(option) !== "doing")),
      onSelect: () => void setStatus(picked, option),
    }));
  const days = (ids: string[], at: At): MenuEntry[] => {
    const picked = of(ids);
    const monday = addDays(today, ((8 - dateOf(today).getDay()) % 7) || 7);
    return [
      { label: "Today", onSelect: () => void setDay(picked, today) },
      { label: "Tomorrow", onSelect: () => void setDay(picked, addDays(today, 1)) },
      { label: "Next Monday", onSelect: () => void setDay(picked, monday) },
      { label: "Pick a day…", hint: "D", onSelect: () => setPanel({ kind: "day", ids, at }) },
      ...(picked.some((entry) => entry.due) ? (["divider", { label: "No day", onSelect: () => void setDay(picked, null) }] as const) : []),
    ];
  };
  const everything = (ids: string[], at: At): MenuEntry[] => {
    const picked = of(ids);
    const [only] = picked;
    if (!only) return [];
    const one = picked.length === 1;
    const pages = picked.filter((entry) => entry.note).length;
    const icon = (name: Parameters<typeof Icon>[0]["name"]) => <Icon name={name} className="size-4" />;
    return [
      { label: picked.every((entry) => isOver(entry.status)) ? "Open again" : "Tick", icon: icon("check"), hint: "Space", onSelect: () => onTick(ids) },
      { label: "Status", icon: icon("tasks"), submenu: statuses(picked) },
      { label: "Day", icon: icon("calendar"), submenu: days(ids, at) },
      ...(pages > 0
        ? ([
            { label: "Move to…", icon: icon("move"), hint: "M", onSelect: () => actions.move(ids) },
            { label: "Add a tag…", icon: icon("tag"), hint: "T", onSelect: () => actions.tag(ids) },
          ] as const)
        : []),
      ...(one && list.current ? [selectEntry(list.current, ids[0]!)] : []),
      ...(one ? (["divider", ...openItems(only.path).filter((item) => item === "divider" || !item.label.startsWith("Copy"))] as const) : []),
      ...(one ? [{ label: only.row ? "Copy link to its page" : "Copy link", icon: icon("link"), onSelect: () => copyLink(only.path) }] : []),
      ...(pages > 0 ? (["divider", { label: "Move to the trash", icon: icon("trash"), hint: "Del", danger: true, onSelect: () => actions.trash(ids) }] as const) : []),
    ];
  };

  const panels = (
    <>
      {panel?.kind === "status" && <PointMenu {...panel.at} label="Status" items={statuses(of(panel.ids))} onClose={() => setPanel((now) => (now === panel ? null : now))} />}
      {panel?.kind === "menu" && <PointMenu {...panel.at} label="What to do with it" items={everything(panel.ids, panel.at)} onClose={() => setPanel((now) => (now === panel ? null : now))} />}
      {panel?.kind === "day" && (
        <div className="kasten-tasks-day-panel" style={{ left: Math.min(panel.at.x, window.innerWidth - 220), top: Math.max(8, Math.min(panel.at.y, window.innerHeight - 48)) }}>
          <DateField autoFocus label="Due" value={shared(of(panel.ids))} onChange={(day) => void setDay(of(panel.ids), day)} onLeave={close} />
        </div>
      )}
      {panel?.kind === "trash" && (
        <ConfirmDialog
          title={`Move ${counted(panel.paths, "task")} to the trash?`}
          confirm="Move to trash"
          danger
          alert
          onClose={close}
          onConfirm={() => {
            close();
            trash(panel.paths);
          }}
        >
          <p>Each one can come back from Trash.</p>
        </ConfirmDialog>
      )}
    </>
  );
  return { actions, panel, setPanel, panels, busy, setBusy, list, close, menuAt: (id: string, at: At) => {
    const picked = list.current?.state.picked;
    setPanel({ kind: "menu", ids: picked?.has(id) ? [...picked] : [id], at });
  } };
}

/** The day they all have, or "". */
const shared = (entries: readonly TaskEntry[]): string => (entries.every((entry) => entry.due === entries[0]?.due) ? (entries[0]?.due ?? "") : "");

interface BarProps {
  keys: ListKeys;
  total: number;
  tasks: ReturnType<typeof useTaskActions>;
}

/** The bar over the list and the page beside it, while something is picked. */
export function TaskPicks({ keys, total, tasks }: BarProps) {
  const picked = useListState(keys, (s) => s.picked);
  const notes = useWorkspace((s) => s.notes);
  const bar = useRef<HTMLDivElement>(null);
  const { actions, panel, setPanel, busy, setBusy, close } = tasks;
  const ids = [...picked];
  const run = (verb: string, action: Parameters<typeof runOnPages>[0]) => {
    setPanel(null);
    void runOnPages(action, setBusy, verb).then((ok) => ok && keys.clear());
  };
  const paths = panel && "paths" in panel ? panel.paths : [];
  const all = panel?.kind === "move" ? projects(notes) : [];
  return (
    <PickBar label="Picked tasks" count={picked.size} says={busy ?? undefined} busy={busy !== null} total={total} onPickAll={keys.pickAll} onAll={() => actions.all(ids)} onClear={keys.clear} place="over" bar={bar}>
      <PickAction label="Status" keys="S" onPress={() => actions.status(ids)} />
      <PickAction label="Date" keys="D" onPress={() => actions.date(ids)} />
      <PickAction label="Move" keys="M" open={panel?.kind === "move"} onPress={() => (panel?.kind === "move" ? close() : actions.move(ids))}>
        {panel?.kind === "move" && (
          <Picker
            label="Move to"
            placeholder="Move to a project…"
            options={[{ key: "", label: "Pages", detail: "No project", icon: lineIcon("page") }, ...all.map((p) => ({ key: p.project!, label: titleOf(p), icon: iconOf(p) }))]}
            onPick={(key) => run("Moving", (deps) => moveTo(deps, paths, key || null, key ? titleOf(all.find((p) => p.project === key)!) : "Pages"))}
            empty="No project matches"
            within={bar}
            onClose={() => setPanel(null)}
          />
        )}
      </PickAction>
      <PickAction label="Tag" keys="T" open={panel?.kind === "tag"} onPress={() => (panel?.kind === "tag" ? close() : actions.tag(ids))}>
        {panel?.kind === "tag" && (
          <Picker
            label="Add tag"
            placeholder="Find or type a tag…"
            options={tagCounts(notes).map((t) => ({ key: t.tag, label: `#${t.tag}`, detail: String(t.count) }))}
            onPick={(tag) => run("Tagging", (deps) => addTag(deps, paths, tag))}
            create={{
              label: (text) => {
                const tag = cleanTag(text);
                return tag && !tagCounts(notes).some((t) => t.tag.toLowerCase() === tag.toLowerCase()) ? `Add #${tag}` : null;
              },
              run: (text) => run("Tagging", (deps) => addTag(deps, paths, cleanTag(text)!)),
            }}
            empty="A tag has letters, digits, - _ or /"
            within={bar}
            onClose={() => setPanel(null)}
          />
        )}
      </PickAction>
    </PickBar>
  );
}
