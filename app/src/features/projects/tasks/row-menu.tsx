// What can be done with one task or to-do of a project, in its row's menu: what
// the list's keys and the bar for picked rows do, in words.

import { addDays, dateOf, nearDay } from "../../../lib/dates";
import type { MenuEntry, MenuItem } from "../../../shell/menu-types";
import { copyLink, openItems } from "../../../shell/open-menu/items";
import { Icon, type IconName } from "../../../ui/Icon";
import { STATUS_NAMES, STATUSES, StatusMark } from "../../../ui/StatusMark";
import { setDay, setStatus, tick } from "./actions";
import type { TaskItem, TaskKeys } from "./model";

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

/** The statuses the rows can have. A to-do on a page is open or done, and nothing between. */
export const statusItems = (items: readonly TaskItem[], keys: TaskKeys): MenuItem[] =>
  STATUSES.filter((s) => keys.words[s] && (items.some((i) => i.note) || s === "todo" || s === "done")).map((s) => ({
    label: STATUS_NAMES[s],
    icon: <StatusMark status={s} label="" />,
    checked: items[0]?.status === s,
    onSelect: () => void setStatus(items, s, keys),
  }));

interface Deeds {
  /** "Select", from the list it stands in. */
  select: MenuItem;
  /** Opens the field that reads a day, the projects and the tags; the last asks first where it has to. */
  onDay(): void;
  onMove(): void;
  onTag(): void;
  onTrash(): void;
}

export function taskItems(item: TaskItem, keys: TaskKeys, today: string, { select, onDay, onMove, onTag, onTrash }: Deeds): MenuEntry[] {
  const one = [item];
  const over = item.status === "done" || item.status === "dropped";
  const to = (day: string) => () => void setDay(one, day, nearDay(day, today), keys);
  const monday = addDays(today, (8 - dateOf(today).getDay()) % 7 || 7);
  return [
    { label: over ? "Open again" : "Tick", icon: icon("check"), hint: "Space", onSelect: () => void tick(one, keys) },
    { label: "Status", icon: icon("tasks"), submenu: statusItems(one, keys) },
    {
      label: "Day",
      icon: icon("calendar"),
      submenu: [
        { label: "Today", onSelect: to(today) },
        { label: "Tomorrow", onSelect: to(addDays(today, 1)) },
        { label: "Next Monday", onSelect: to(monday) },
        { label: "Pick a day…", hint: "D", onSelect: onDay },
        ...(item.due ? (["divider", { label: "No day", onSelect: () => void setDay(one, null, "no day", keys) }] as const) : []),
      ],
    },
    ...(item.note
      ? [
          { label: "Move to…", icon: icon("move"), hint: "M", onSelect: onMove },
          { label: "Add a tag…", icon: icon("tag"), hint: "T", onSelect: onTag },
        ]
      : []),
    select,
    "divider",
    ...openItems(item.path).filter((entry) => entry === "divider" || !entry.label.startsWith("Copy")),
    { label: item.line ? "Copy link to its page" : "Copy link", icon: icon("link"), onSelect: () => copyLink(item.path) },
    ...(item.note ? (["divider", { label: "Move to the trash", icon: icon("trash"), hint: "Del", danger: true, onSelect: onTrash }] as const) : []),
  ];
}
