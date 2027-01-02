// What can be done with the picked tasks, each with its key: a status, a day,
// another project, a tag, the trash. The last three are for task pages; a
// to-do line belongs to its page.

import { useMemo, useRef } from "react";

import { addDays, dayFrom, nearDay } from "../../../lib/dates";
import { readTyped } from "../../../lib/typed-day";
import { PickAction, PickBar, PickDivider } from "../../../ui/PickBar";
import { STATUS_NAMES, STATUSES, StatusMark, type Status } from "../../../ui/StatusMark";
import { cleanTag } from "../../library/bulk";
import { Picker } from "../../library/Picker";
import { iconOf, titleOf } from "../../workspace/names";
import { usePrefs } from "../../workspace/prefs";
import { isArchived } from "../../workspace/project-order";
import { useWorkspace } from "../../workspace/store";
import { projects } from "../../workspace/tree";
import type { TaskItem, TaskKeys } from "./model";

export type BarMenu = "status" | "date" | "move" | "tag";

interface Props {
  picked: readonly TaskItem[];
  total: number;
  folder: string;
  keys: TaskKeys;
  menu: BarMenu | null;
  place: "foot" | "under";
  onMenu(menu: BarMenu | null): void;
  onPickAll(): void;
  onClear(): void;
  onStatus(status: Status): void;
  onDay(day: string | null, said: string): void;
  onMove(project: string, where: string): void;
  onTag(tag: string): void;
  onTrash(): void;
}

export function TasksBar({ picked, total, folder, keys, menu, place, onMenu, onPickAll, onClear, onStatus, onDay, onMove, onTag, onTrash }: Props) {
  const bar = useRef<HTMLDivElement>(null);
  const notes = useWorkspace((s) => s.notes);
  const weekStart = usePrefs((s) => s.weekStart);
  const noPages = !picked.some((i) => i.note);
  const today = dayFrom(0);
  const places = useMemo(() => (menu === "move" ? projects(notes).filter((p) => p.project && p.project !== folder && !isArchived(p)) : []), [menu, notes, folder]);
  const tags = useMemo(() => (menu === "tag" ? [...new Set(notes.flatMap((n) => n.tags))].sort((a, b) => a.localeCompare(b)) : []), [menu, notes]);
  const toggle = (next: BarMenu) => onMenu(menu === next ? null : next);
  const popup = { within: bar, onClose: () => onMenu(null) };
  const typed = (text: string) => (text.trim() ? readTyped(text, { weekStart }) : null);
  const newTag = (text: string) => {
    const tag = cleanTag(text);
    return tag && !tags.some((t) => t.toLowerCase() === tag.toLowerCase()) ? tag : null;
  };
  return (
    <PickBar label="Picked tasks" bar={bar} place={place} count={picked.length} total={total} onPickAll={onPickAll} onClear={onClear}>
      <PickAction label="Status" keys="S" open={menu === "status"} onPress={() => toggle("status")}>
        {menu === "status" && (
          <Picker
            {...popup}
            label="Status"
            placeholder="Set the status…"
            options={STATUSES.filter((s) => keys.words[s]).map((s) => ({ key: s, label: STATUS_NAMES[s], icon: <StatusMark status={s} label="" /> }))}
            onPick={(status) => onStatus(status as Status)}
          />
        )}
      </PickAction>
      <PickAction label="Date" keys="D" open={menu === "date"} onPress={() => toggle("date")}>
        {menu === "date" && (
          <Picker
            {...popup}
            label="Date"
            placeholder="Friday, 2 oct, in 3 weeks…"
            options={[
              { key: today, label: "Today" },
              { key: addDays(today, 1), label: "Tomorrow" },
              { key: addDays(today, 7), label: "In a week", detail: nearDay(addDays(today, 7), today) },
              { key: "", label: "No day" },
            ]}
            empty="No day that can be read"
            onPick={(day) => onDay(day || null, day ? nearDay(day, today) : "no day")}
            create={{ label: (text) => typed(text)?.says ?? null, run: (text) => typed(text) && onDay(typed(text)!.value.slice(0, 10), nearDay(typed(text)!.value.slice(0, 10), today)) }}
          />
        )}
      </PickAction>
      <PickAction label="Move" keys="M" disabled={noPages} open={menu === "move"} onPress={() => toggle("move")}>
        {menu === "move" && (
          <Picker {...popup} label="Move to" placeholder="Move to a project…" empty="No other project" options={places.map((p) => ({ key: p.project!, label: titleOf(p), icon: iconOf(p) }))} onPick={(key) => onMove(key, titleOf(places.find((p) => p.project === key)!))} />
        )}
      </PickAction>
      <PickAction label="Tag" keys="T" disabled={noPages} open={menu === "tag"} onPress={() => toggle("tag")}>
        {menu === "tag" && (
          <Picker
            {...popup}
            label="Add tag"
            placeholder="Find or type a tag…"
            empty="A tag has letters, digits, - _ or /"
            options={tags.map((t) => ({ key: t, label: `#${t}` }))}
            onPick={onTag}
            create={{ label: (text) => (newTag(text) ? `Add #${newTag(text)}` : null), run: (text) => newTag(text) && onTag(newTag(text)!) }}
          />
        )}
      </PickAction>
      <PickDivider />
      <PickAction label="Trash" keys="Del" danger disabled={noPages} onPress={onTrash} />
    </PickBar>
  );
}
