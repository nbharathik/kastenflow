// Where a pane is, part by part, for the row above it: the way down to what
// is open, each part a place to go to with the list of what is beside it.
// The last part is where you are; a page's own name waits there until its
// title has scrolled out of sight.

import { type ReactNode, type RefObject } from "react";

import { lazyNow } from "../lib/lazy-now";
import { trailOf } from "../features/boards/canvas/trail";
import { boardTitle, useBoards } from "../features/boards/store";
import { dayOfPath, pageOfPlace } from "../features/journal/day-path";
import { isDiagramPath, projectOfPath, titleOfPath } from "../features/diagrams/names";
import { deckTitle, useDecks } from "../features/slides/store";
import { useSourceTitle } from "../features/sources/store";
import { isDraft } from "../features/workspace/drafts";
import { iconOf, titleOf } from "../features/workspace/names";
import { projectOfView } from "../features/workspace/project-place";
import { howFrom, useWorkspace } from "../features/workspace/store";
import type { Place, ViewId } from "../features/workspace/tabs";
import { ancestors, inboxCards, inOtherFolder, noteAt, projects } from "../features/workspace/tree";
import { useSmartPage } from "../features/pages/present/actions";
import { longDay } from "../lib/dates";
import { useToday } from "../lib/use-today";
import { withoutPageEnding } from "../lib/vault/note-name";
import type { NoteMeta } from "../lib/vault/types";
import { viewById } from "../plugins/contributions";
import { faceWithout } from "../plugins/off";
import { lineIcon } from "../ui/glyph";
import { IconOrEmoji } from "../ui/IconOrEmoji";
import type { PaneCrumb } from "../ui/PaneBar";
import { notesBeside, placesBeside, viewsBeside, type Beside } from "./beside";
import { findNav } from "./nav";
import { openMenuHandlers } from "./open-menu";
import type { PaneBarParts } from "./pane-bar";

const SiblingsMenu = lazyNow(() => import("./SiblingsMenu").then((m) => m.SiblingsMenu));

/** The list a part opens. What is in it is read as it opens. */
const siblings = (name: string, items: () => Beside[], current: string) =>
  function open(anchor: RefObject<HTMLElement | null>, onClose: () => void): ReactNode {
    return (
      <SiblingsMenu label={`Beside ${name}`} items={items()} current={current} anchor={anchor} onClose={onClose} />
    );
  };

/** Views with a name of their own that the sidebar does not list. */
const NAMES: Partial<Record<string, string>> = { home: "Home", overview: "Projects", web: "Browser" };
export const viewName = (view: string): string => NAMES[view] ?? findNav(view as ViewId)?.label ?? faceWithout(view)?.title ?? "";

/** A view as a part of the path. */
function viewCrumb(view: ViewId): PaneCrumb {
  const nav = view === "web" ? "browser" : view === "overview" ? "projects" : view;
  const label = viewName(view);
  return {
    id: `view:${view}`,
    label,
    icon: <IconOrEmoji icon={lineIcon(view === "home" ? "home" : (findNav(nav as ViewId)?.icon ?? faceWithout(view)?.icon ?? "page"))} />,
    onOpen: (event) => useWorkspace.getState().go({ view: nav as ViewId }, howFrom(event)),
    siblings: siblings(label, viewsBeside, nav),
  };
}

/** A note as a part of the path: opened as anywhere, by the keys held and by its Open menu. */
function noteCrumb(notes: readonly NoteMeta[], note: NoteMeta): PaneCrumb {
  const label = titleOf(note);
  return {
    id: note.path,
    label,
    icon: <IconOrEmoji icon={iconOf(note)} />,
    onOpen: (event) => useWorkspace.getState().openPath(note.path, howFrom(event)),
    onContextMenu: openMenuHandlers(note.path).onContextMenu,
    ahead: note.path,
    siblings: siblings(label, () => notesBeside(notes, note), note.path),
  };
}

/** Where a page that is in no project and under no page is found. */
function homeOf(notes: readonly NoteMeta[], note: NoteMeta): ViewId {
  if (note.kind === "project") return "projects";
  if (note.kind === "journal") return "journal";
  if (note.kind === "highlight") return "highlights";
  if (note.kind === "chat") return "chat";
  return inboxCards(notes).some((n) => n.path === note.path) ? "inbox" : "library";
}

/** That view as a part of the way to `note`. A page of no project says where the sidebar shows it: in Pages, or in a folder of the person's own. */
function homeCrumb(notes: readonly NoteMeta[], note: NoteMeta): PaneCrumb {
  const home = viewCrumb(homeOf(notes, note));
  if (home.id !== "view:library") return home;
  if (inOtherFolder(note.path)) return { ...home, label: note.path.slice(0, note.path.lastIndexOf("/")), icon: <IconOrEmoji icon={lineIcon("folder-open")} /> };
  return note.kind === "page" ? { ...home, label: "Pages", icon: <IconOrEmoji icon={lineIcon("page")} /> } : home;
}

/** The way down to a page: its project and the pages above it, or the view it is found in. */
export function pagePath(notes: readonly NoteMeta[], note: NoteMeta, titleAway: boolean): PaneCrumb[] {
  const project = note.kind !== "project" && note.project ? projects(notes).find((p) => p.project === note.project) : undefined;
  const above = [...(project ? [project] : []), ...ancestors(notes, note).filter((a) => a.path !== project?.path)];
  const way = above.length > 0 ? above.map((n) => noteCrumb(notes, n)) : [homeCrumb(notes, note)];
  return [...way, { ...noteCrumb(notes, note), onOpen: undefined, away: !titleAway }];
}

/** Every part of the way to `place`. */
export function usePath(place: Place, parts: PaneBarParts | undefined, titleAway: boolean): PaneCrumb[] {
  const { view, path } = place;
  const notes = useWorkspace((s) => s.notes);
  const boards = useBoards((s) => (view === "boards" ? s.list : null));
  const decks = useDecks((s) => (view === "slides" ? s.list : null));
  const source = useSourceTitle(view === "highlights" ? (path ?? "") : "");
  const today = useToday();
  // A smart page fills the view and shows no title of its own.
  const untitled = useSmartPage(view === "page" ? (path ?? "") : "");

  if (view === "page") {
    const note = path ? noteAt(notes, path) : undefined;
    if (note) return pagePath(notes, note, titleAway || untitled);
    return [{ id: "page", label: isDraft(path) ? "New page" : (withoutPageEnding(path?.split("/").pop() ?? "") || "Page") }];
  }
  const top: PaneCrumb = { ...viewCrumb(view), count: parts?.count };
  const here = (label: string, icon?: string): PaneCrumb[] => [
    top,
    { id: path ?? label, label, icon: icon ? <IconOrEmoji icon={icon} /> : undefined, siblings: siblings(label, () => placesBeside(place), path ?? "") },
  ];
  if (view === "journal") {
    const label = longDay(dayOfPath(path, today));
    const project = projectOfView(place, notes);
    // A project's day is under the project, as every view of the project is.
    const way = project ? [viewCrumb("projects"), noteCrumb(notes, project)] : [top];
    return [...way, { id: path ?? label, label, siblings: siblings(label, () => placesBeside(place), pageOfPlace(place, today)), away: !titleAway }];
  }
  if (parts?.path?.length) return [{ ...top, named: path === undefined }, ...parts.path];
  /** The project a whiteboard or a diagram is in, as the part before it. */
  const projectAt = (at: string): PaneCrumb[] => {
    const folder = projectOfPath(at);
    const project = folder ? projects(notes).find((p) => p.project === folder) : undefined;
    return project ? [noteCrumb(notes, project)] : [];
  };
  if (path && isDiagramPath(path)) return [top, ...projectAt(path), ...here(titleOfPath(path)).slice(1)];
  // A plugin's file is named as on its tab, and by itself while the plugin is off or still loading. What starts with "#" is no file.
  const file = path && !path.startsWith("#") ? (viewById(view)?.face?.(place) ?? faceWithout(view, path)) : null;
  if (file) return here(file.title, lineIcon(file.icon));
  if (path && boards) {
    const [, board] = here(boardTitle(boards, path));
    // The boards it was reached through, one inside the other.
    const through = trailOf(path).map((at): PaneCrumb => {
      const label = boardTitle(boards, at);
      return { id: at, label, onOpen: (event) => useWorkspace.getState().openPath(at, howFrom(event)), onContextMenu: openMenuHandlers(at).onContextMenu, ahead: at, siblings: siblings(label, () => placesBeside({ view, path: at }), at) };
    });
    return [top, ...projectAt(path), ...through, board!];
  }
  if (path && decks) return here(deckTitle(decks, path), lineIcon("present"));
  if (path && view === "tags") {
    // The count is of the tag's pages, so it stands at the tag.
    const [tags, tag] = here(path);
    return [{ ...tags!, count: undefined }, { ...tag!, count: parts?.count }];
  }
  if (path && view === "highlights") return here(source, lineIcon("book"));
  if (path && view === "overview") {
    const project = noteAt(notes, path);
    return here(project ? titleOf(project) : "Project overview", project && iconOf(project));
  }
  if (path && view === "graph") {
    const page = noteAt(notes, path);
    if (page) return here(titleOf(page), iconOf(page));
  }
  return [top];
}
