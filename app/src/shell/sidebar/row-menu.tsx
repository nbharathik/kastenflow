// What a row's ••• and its right-click offer, for each kind of row. Worked
// out when the menu opens, so that rows at rest carry none of it.

import { startNewBoard } from "../../features/boards/store";
import { hiddenItem } from "../../features/hidden-from-ai/switch";
import { organiseItems } from "../../features/organise/menu";
import { publishItem } from "../../features/publish/request";
import { backItem } from "../../features/projects/back/request";
import { askToExport } from "../../features/projects/export/request";
import { homeItem, overviewItems, saveSetupItem, talkItem } from "../../features/projects/home-menu";
import { openOverview } from "../../features/projects/overview/open";
import { movePageToTrash } from "../../features/projects/trash/request";
import { startNewDeck } from "../../features/slides/store";
import { editorKeys } from "../../features/shortcuts/editor-keys";
import { titleOf } from "../../features/workspace/names";
import { HOLDS_PAGES } from "../../features/workspace/page/new-page-home";
import { nestNote } from "../../features/workspace/placing";
import { usePrefs } from "../../features/workspace/prefs";
import { moveProject, setArchived } from "../../features/workspace/project-actions";
import { groupOf, projectKey } from "../../features/workspace/project-order";
import { moveStep, siblingsOf } from "../../features/workspace/reorder";
import { useWorkspace } from "../../features/workspace/store";
import { movable, projects, treeOf } from "../../features/workspace/tree";
import { useShell } from "../../lib/store";
import type { NoteMeta } from "../../lib/vault/types";
import { Icon, type IconName } from "../../ui/Icon";
import type { MenuEntry, MenuItem } from "../menu-types";
import { openItems } from "../open-menu";
import { opensEntry } from "../PageOpens";
import { showOverviewTab } from "../../features/projects/overview/overview-tab";
import { duplicateFile, moveFile, projectOfFile } from "./file-acts";
import type { SideRow } from "./rows";
import { setOpen } from "./tree-state";

const icon = (name: IconName, turn = "") => <Icon name={name} className={`size-4 ${turn}`} />;

/** What the menu needs to know of the tree around the row. */
export interface MenuAround {
  picked: boolean;
  /** Something is picked already: the next one is picked with a click. */
  picking: boolean;
  /** The projects listed beside this one, in order, by their keys. */
  projects: readonly string[];
  pick(): void;
  rename(): void;
}

/** Makes a page in the project or page of `row`, whose row opens to show it. */
export function addPage(row: SideRow): void {
  const { note } = row;
  if (!note || !HOLDS_PAGES.has(note.kind)) return;
  if (!row.open) setOpen(note.path, true);
  const { newPage } = useWorkspace.getState();
  if (note.kind === "project") newPage({ project: note.project });
  else newPage({ parent: note.path });
}

/** Opens the saved table a project's row lists. */
export function openProjectView(row: SideRow, how: Parameters<typeof openOverview>[1] = "here"): void {
  if (!row.note?.project) return;
  showOverviewTab(row.note.project, `table:${row.title}`);
  openOverview(row.note, how);
}

/** Moves a listed project a place up (-1) or down (1) among the pinned ones, or among the rest. */
export function stepProject(shown: readonly string[], key: string, step: -1 | 1): boolean {
  const at = shown.indexOf(key);
  const { start, end } = groupOf(shown, usePrefs.getState().pinnedProjects, at);
  return at >= 0 && at + step >= start && at + step <= end && moveProject(shown, at, at + step);
}

const favouriteItem = (path: string): MenuItem => {
  const { favourites, toggleFavourite } = usePrefs.getState();
  return { label: favourites.includes(path) ? "Remove from Favourites" : "Add to Favourites", icon: icon("star"), onSelect: () => toggleFavourite(path) };
};

function projectItems(note: NoteMeta, row: SideRow, { projects: listed }: MenuAround): MenuEntry[] {
  if (row.quiet) return ["divider", { label: "Unarchive", icon: icon("undo"), onSelect: () => void setArchived(note, false) }];
  const key = projectKey(note);
  const at = listed.indexOf(key);
  const { start, end } = groupOf(listed, usePrefs.getState().pinnedProjects, at);
  return [
    "divider",
    { label: row.pinned ? "Unpin" : "Pin to top", icon: icon("pin"), onSelect: () => usePrefs.getState().togglePinnedProject(key) },
    ...(at > start ? [{ label: "Move up", icon: icon("chevron-up"), hint: editorKeys("Alt+↑"), onSelect: () => void stepProject(listed, key, -1) }] : []),
    ...(at >= 0 && at < end ? [{ label: "Move down", icon: icon("chevron-down"), hint: editorKeys("Alt+↓"), onSelect: () => void stepProject(listed, key, 1) }] : []),
    ...organiseItems(note),
    talkItem(note),
    homeItem(note),
    ...backItem(note.project),
    { label: "Export project…", icon: icon("upload"), onSelect: () => askToExport(note.project) },
    saveSetupItem(note.project),
    { label: "Archive project", icon: icon("archive"), onSelect: () => void setArchived(note, true) },
  ];
}

function noteItems(note: NoteMeta, row: SideRow, around: MenuAround): MenuEntry[] {
  const { path } = note;
  const { notes, duplicate } = useWorkspace.getState();
  const { pinnedPages, togglePinnedPage } = usePrefs.getState();
  const project = note.kind === "project";
  const holdsPages = HOLDS_PAGES.has(note.kind);
  const pinned = pinnedPages.includes(path);
  const beside = siblingsOf(notes, note)?.list ?? [];
  const at = beside.findIndex((n) => n.path === path);
  const holder = note.parent ? treeOf(notes).byId.get(note.parent) : undefined;
  return [
    { label: around.picked ? "Unpick" : around.picking ? "Pick" : "Select", icon: icon("circle-check"), hint: around.picking ? "Click" : undefined, onSelect: around.pick },
    "divider",
    favouriteItem(path),
    ...(note.kind === "page" ? [{ label: pinned ? "Unpin from the top" : "Pin to the top", icon: icon("pin"), onSelect: () => togglePinnedPage(path) }] : []),
    "divider",
    ...openItems(path),
    opensEntry(note),
    publishItem(note, icon("globe")),
    "divider",
    ...(note.kind === "journal" ? [] : [{ label: "Rename", icon: icon("edit"), hint: "F2", onSelect: around.rename }]),
    ...(holdsPages ? [{ label: project ? "Add a page" : "Add a sub-page", icon: icon("page-plus"), onSelect: () => addPage(row) }] : []),
    ...(project
      ? [
          { label: "New whiteboard here", icon: icon("board"), onSelect: () => startNewBoard(note.project) },
          { label: "New deck here", icon: icon("present"), onSelect: () => startNewDeck(note.project) },
          ...overviewItems(note),
        ]
      : []),
    ...(movable(note)
      ? [
          { label: "Duplicate", icon: icon("copy"), onSelect: () => void duplicate(path) },
          { label: "Move to…", icon: icon("move-to"), onSelect: () => useShell.getState().setMoving(path) },
        ]
      : []),
    ...(at > 0 ? [{ label: "Move up", icon: icon("chevron-up"), hint: editorKeys("Alt+↑"), onSelect: () => void moveStep(path, -1) }] : []),
    ...(at >= 0 && at < beside.length - 1 ? [{ label: "Move down", icon: icon("chevron-down"), hint: editorKeys("Alt+↓"), onSelect: () => void moveStep(path, 1) }] : []),
    hiddenItem(path, titleOf(note)),
    ...(holder?.kind === "page" && holder.path !== path ? [{ label: `Take out of “${titleOf(holder)}”`, icon: icon("move-to"), onSelect: () => void nestNote(path, null) }] : []),
    ...(project && row.depth === (row.quiet ? 1 : 0) && row.section !== "Favourites" && row.section !== "Recent" ? projectItems(note, row, around) : []),
    { foot: [{ label: "Move to Trash", icon: icon("trash"), danger: true, onSelect: () => movePageToTrash(note) }] },
  ];
}

/** Whether a row has a menu at all: a "Show more" has none. */
export const hasMenu = (row: SideRow): boolean => row.kind === "note" || row.kind === "file" || row.kind === "view" || row.kind === "folder";

/** The commands that do the same to the page open, by the row's label. */
const COMMANDS: Record<string, string> = {
  "Add to Favourites": "favourite-page",
  "Remove from Favourites": "favourite-page",
  "Pin to the top": "pin-page",
  "Unpin from the top": "pin-page",
  "Publish to the web…": "publish",
  "Published on the web…": "publish",
  "Copy link": "copy-link",
  "Move to…": "move",
  Duplicate: "duplicate",
  "Move to Trash": "trash-page",
};

/** Adds each command, whose key then shows. Only for the page open in front: that is what a key acts on. */
function withCommands(entries: MenuEntry[]): MenuEntry[] {
  const named = (item: MenuItem): MenuItem => (COMMANDS[item.label] && !item.hint ? { ...item, command: COMMANDS[item.label] } : item);
  return entries.map((entry) => {
    if (entry === "divider") return entry;
    if ("foot" in entry) return { foot: entry.foot.map(named) };
    return "onSelect" in entry ? named(entry) : entry;
  });
}

export function rowMenu(row: SideRow, around: MenuAround): MenuEntry[] {
  const entries = entriesOf(row, around);
  const { place } = useWorkspace.getState();
  return row.kind === "note" && place.view === "page" && place.path === row.path ? withCommands(entries) : entries;
}

function entriesOf(row: SideRow, around: MenuAround): MenuEntry[] {
  const { path, note } = row;
  if (row.kind === "note" && note) return noteItems(note, row, around);
  if (row.kind === "file" && path) {
    const { notes } = useWorkspace.getState();
    const mine = projectOfFile(path);
    const others = projects(notes).filter((p) => p.project && p.project !== mine);
    const places: MenuEntry[] = others.map((p) => ({ id: p.project!, label: titleOf(p), title: titleOf(p), icon: icon("folder"), onSelect: () => moveFile(path, p.project!) }));
    if (mine) places.push(...(places.length > 0 ? ["divider" as const] : []), { id: "", label: "Not in a project", icon: icon("page"), onSelect: () => moveFile(path, null) });
    return [
      favouriteItem(path),
      "divider",
      ...openItems(path),
      "divider",
      { label: "Rename", icon: icon("edit"), hint: "F2", onSelect: around.rename },
      { label: "Duplicate", icon: icon("copy"), onSelect: () => duplicateFile(row) },
      ...(places.length > 0 ? [{ label: "Move to project", icon: icon("move-to"), submenu: places }] : []),
      hiddenItem(path, row.title),
      { foot: [{ label: "Move to Trash", icon: icon("trash"), danger: true, onSelect: () => void useWorkspace.getState().trash(path) }] },
    ];
  }
  if (row.kind === "folder" && path) return [hiddenItem(path, row.title)];
  if (row.kind !== "view") return [];
  return [
    { label: "Open", icon: icon("open"), onSelect: () => openProjectView(row) },
    { label: "Open in new tab", icon: icon("external"), onSelect: () => openProjectView(row, "tab") },
    { label: "Open to the right", icon: icon("split"), onSelect: () => openProjectView(row, "right") },
  ];
}
