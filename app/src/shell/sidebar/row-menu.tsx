// What a row's ••• and its right-click offer, for each kind of row. Worked
// out when the menu opens, so that rows at rest carry none of it.

import { startNewBoard } from "../../features/boards/store";
import { hiddenItem } from "../../features/hidden-from-ai/switch";
import { publishItem } from "../../features/publish/request";
import { overviewItems } from "../../features/projects/home-menu";
import { openOverview } from "../../features/projects/overview/open";
import { movePageToTrash } from "../../features/projects/trash/request";
import { wholeProjectItem } from "../../features/projects/whole-menu";
import { startNewDeck } from "../../features/slides/store";
import { editorKeys } from "../../features/shortcuts/editor-keys";
import { titleOf } from "../../features/workspace/names";
import { addPageIn, addPageLabel } from "../../features/workspace/page/add-page";
import { HOLDS_PAGES } from "../../features/workspace/page/new-page-home";
import { nestNote } from "../../features/workspace/placing";
import { usePrefs } from "../../features/workspace/prefs";
import { moveProject, setArchived } from "../../features/workspace/project-actions";
import { groupOf, projectKey } from "../../features/workspace/project-order";
import { moveStep, siblingsOf } from "../../features/workspace/reorder";
import { useWorkspace } from "../../features/workspace/store";
import { holderOf, movable, projects } from "../../features/workspace/tree";
import { useShell } from "../../lib/store";
import type { NoteMeta } from "../../lib/vault/types";
import { Icon, type IconName } from "../../ui/Icon";
import { favouriteItem } from "../favourite-item";
import type { MenuEntry, MenuItem } from "../menu-types";
import { homeItem, linkItem, openEntries } from "../open-menu";
import { selectItem } from "../select-entry";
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
  addPageIn(note);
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

const stepUp = (move: () => void): MenuItem => ({ label: "Move up", icon: icon("chevron-up"), hint: editorKeys("Alt+↑"), onSelect: move });
const stepDown = (move: () => void): MenuItem => ({ label: "Move down", icon: icon("chevron-down"), hint: editorKeys("Alt+↓"), onSelect: move });

/** Pinning a listed project, and its place in the list. */
function projectPlace(note: NoteMeta, row: SideRow, { projects: listed }: MenuAround): MenuEntry[] {
  const key = projectKey(note);
  const at = listed.indexOf(key);
  const { start, end } = groupOf(listed, usePrefs.getState().pinnedProjects, at);
  return [
    { label: row.pinned ? "Unpin" : "Pin to the top", icon: icon("pin"), onSelect: () => usePrefs.getState().togglePinnedProject(key) },
    ...(at > start ? [stepUp(() => void stepProject(listed, key, -1))] : []),
    ...(at >= 0 && at < end ? [stepDown(() => void stepProject(listed, key, 1))] : []),
  ];
}

/** Takes the page out of the one it is in. What is directly in a project lies in its folder, and leaves that too. */
function takeOutItem(note: NoteMeta): MenuItem[] {
  const { notes, move } = useWorkspace.getState();
  const holder = holderOf(notes, note);
  const inFolder = holder?.kind === "project" && note.kind !== "project";
  if (!holder || (inFolder && !movable(note))) return [];
  return [{ label: `Take out of “${titleOf(holder)}”`, icon: icon("move-to"), onSelect: () => void (inFolder ? move(note.path, null) : nestNote(note.path, null)) }];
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
  // Its row in the list of projects, not one it has under Favourites or Recent.
  const listed = project && row.depth === (row.quiet ? 1 : 0) && row.section !== "Favourites" && row.section !== "Recent";
  const shared = [publishItem(note, icon("globe")), hiddenItem(path, titleOf(note))];
  const [overview, overviewIn] = overviewItems(note);
  return [
    ...openEntries(path),
    opensEntry(note),
    ...(project ? [overview] : []),
    "divider",
    selectItem(around.picked, around.pick),
    favouriteItem(path),
    ...(note.kind === "page" ? [{ label: pinned ? "Unpin from the top" : "Pin to the top", icon: icon("pin"), onSelect: () => togglePinnedPage(path) }] : []),
    ...(listed && !row.quiet ? projectPlace(note, row, around) : []),
    ...(at > 0 ? [stepUp(() => void moveStep(path, -1))] : []),
    ...(at >= 0 && at < beside.length - 1 ? [stepDown(() => void moveStep(path, 1))] : []),
    "divider",
    ...(note.kind === "journal" ? [] : [{ label: "Rename", icon: icon("edit"), hint: "F2", onSelect: around.rename }]),
    ...(holdsPages ? [{ label: addPageLabel(note), icon: icon("page-plus"), onSelect: () => addPage(row) }] : []),
    ...(project
      ? [
          { label: "Add a whiteboard", icon: icon("board"), onSelect: () => startNewBoard(note.project) },
          { label: "Add a deck", icon: icon("present"), onSelect: () => startNewDeck(note.project) },
        ]
      : []),
    ...(movable(note)
      ? [
          { label: "Duplicate", icon: icon("copy"), onSelect: () => void duplicate(path) },
          { label: "Move to…", icon: icon("move-to"), onSelect: () => useShell.getState().setMoving(path) },
        ]
      : []),
    ...takeOutItem(note),
    "divider",
    ...linkItem(path),
    ...homeItem(path),
    ...(listed && !row.quiet ? [wholeProjectItem(note, [overviewIn, ...shared]), { label: "Archive project", icon: icon("archive"), onSelect: () => void setArchived(note, true) }] : []),
    ...(listed && row.quiet ? [{ label: "Unarchive project", icon: icon("undo"), onSelect: () => void setArchived(note, false) }] : []),
    ...(listed && !row.quiet ? [] : shared),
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
    // Some lists are worked out when they open.
    if ("submenu" in entry) return { ...entry, get submenu() { return withCommands(entry.submenu); } };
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
      ...openEntries(path),
      "divider",
      favouriteItem(path),
      { label: "Rename", icon: icon("edit"), hint: "F2", onSelect: around.rename },
      { label: "Duplicate", icon: icon("copy"), onSelect: () => duplicateFile(row) },
      ...(places.length > 0 ? [{ label: "Move to project", icon: icon("move-to"), submenu: places }] : []),
      "divider",
      ...linkItem(path),
      ...homeItem(path),
      hiddenItem(path, row.title),
      { foot: [{ label: "Move to Trash", icon: icon("trash"), danger: true, onSelect: () => void useWorkspace.getState().trash(path) }] },
    ];
  }
  if (row.kind === "folder" && path) return [hiddenItem(path, row.title)];
  if (row.kind !== "view") return [];
  return openEntries({ view: "overview" }, { go: (how) => openProjectView(row, how === "full" ? "here" : how) });
}
