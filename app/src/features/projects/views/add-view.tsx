// "Add view": the kinds a project can add, each shown at once with the
// project's tasks or pages in it. Used by the row of tabs and the palette.

import type { NoteMeta, TagView, TagViewKind } from "../../../lib/vault/types";
import type { MenuEntry } from "../../../shell/menu-types";
import { Icon, type IconName } from "../../../ui/Icon";
import { asProject } from "../../workspace/as-project";
import { openProjectTab } from "../overview/open";

interface Kind {
  type: TagViewKind;
  name: string;
  icon: IconName;
  of: "tasks" | "pages";
}

const KINDS: readonly Kind[] = [
  { type: "table", name: "Table", icon: "table", of: "pages" },
  { type: "kanban", name: "Kanban", icon: "kanban", of: "tasks" },
  { type: "timeline", name: "Timeline", icon: "calendar-days", of: "tasks" },
  { type: "gallery", name: "Gallery", icon: "gallery", of: "pages" },
  { type: "list", name: "List", icon: "list", of: "pages" },
  { type: "calendar", name: "Calendar", icon: "calendar", of: "tasks" },
  { type: "chart", name: "Chart", icon: "chart", of: "tasks" },
];

/** Tables of one kind of thing, as they were offered from the start. */
const TABLES: readonly { label: string; name: string; icon: IconName; filter: TagView["filter"] }[] = [
  { label: "Table of pages only", name: "Pages table", icon: "page", filter: [{ key: "type", op: "is", value: "page" }] },
  { label: "Table of cards", name: "Cards", icon: "card", filter: [{ key: "type", op: "is", value: "card" }] },
  { label: "Table of captures", name: "Captures", icon: "zap", filter: [{ key: "tags", op: "contains", value: "capture" }] },
];

// What an entry does loads when it is chosen, not with the page it stands on.
const add = (project: NoteMeta, name: string, view: Partial<TagView>) => asProject(project, (at) => void import("./change-views").then((m) => m.addView(at, name, view)));

export function addViewItems(project: NoteMeta): MenuEntry[] {
  return [
    ...KINDS.map((kind) => ({
      label: kind.name,
      icon: <Icon name={kind.icon} className="size-4" />,
      onSelect: () => add(project, kind.name, kind.type === "table" ? { type: "table" } : { type: kind.type, of: kind.of, columns: undefined, sort: undefined, ...(kind.type === "timeline" ? { scale: "month" } : kind.type === "chart" ? { group_by: "status" } : {}) }),
    })),
    "divider",
    ...TABLES.map((table) => ({ label: table.label, icon: <Icon name={table.icon} className="size-4" />, onSelect: () => add(project, table.name, { type: "table", filter: table.filter }) })),
    "divider",
    { label: "Captures", icon: <Icon name="inbox" className="size-4" />, onSelect: () => asProject(project, (at) => openProjectTab(at, "captures")) },
    { label: "Graph", icon: <Icon name="graph" className="size-4" />, onSelect: () => asProject(project, (at) => openProjectTab(at, "graph")) },
  ];
}
