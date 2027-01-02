// Where a pane is, part by part, for the row above it: the way down to what
// is open, and that as the last one. Each part is a link, and the arrow before
// it lists what is beside it.

import { type ReactNode, type RefObject } from "react";

import { lazyNow } from "../lib/lazy-now";
import { trailOf } from "../features/boards/canvas/trail";
import { boardTitle, useBoards } from "../features/boards/store";
import { dayOfPath, pageOfPlace } from "../features/journal/day-path";
import { isDiagramPath, projectOfPath, titleOfPath } from "../features/diagrams/names";
import { deckTitle, useDecks } from "../features/slides/store";
import { useSourceTitle } from "../features/sources/store";
import { draftSpec, isDraft } from "../features/workspace/drafts";
import { isHomePath } from "../features/workspace/home-page";
import { iconOf, titleOf } from "../features/workspace/names";
import { projectOfView } from "../features/workspace/project-place";
import { howFrom, useWorkspace } from "../features/workspace/store";
import type { Place, Step, ViewId } from "../features/workspace/tabs";
import { ancestors, inboxCards, inOtherFolder, noteAt, projects } from "../features/workspace/tree";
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
import { useHeldIn } from "./held-in";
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

/** A note as a part of the path: opened as anywhere, by the keys held and by its Open menu. The page that is Home stands where the view does. */
function noteCrumb(notes: readonly NoteMeta[], note: NoteMeta): PaneCrumb {
  const label = titleOf(note);
  const home = isHomePath(notes, note.path);
  return {
    id: note.path,
    label,
    icon: <IconOrEmoji icon={iconOf(note)} />,
    onOpen: (event) => (home ? useWorkspace.getState().go({ view: "home" }, howFrom(event)) : useWorkspace.getState().openPath(note.path, howFrom(event))),
    onContextMenu: openMenuHandlers(note.path).onContextMenu,
    ahead: note.path,
    siblings: home ? siblings(label, viewsBeside, "home") : siblings(label, () => notesBeside(notes, note), note.path),
  };
}

/** Where a page that is in no other page is found. */
function homeOf(notes: readonly NoteMeta[], note: NoteMeta): ViewId {
  if (note.kind === "journal") return "journal";
  if (note.kind === "highlight") return "highlights";
  if (note.kind === "chat") return "chat";
  return inboxCards(notes).some((n) => n.path === note.path) ? "inbox" : "library";
}

/** That view as a part of the way to `note`. A page or a project says where the sidebar shows it: in Pages, or in a folder of the person's own. */
function homeCrumb(notes: readonly NoteMeta[], note: NoteMeta): PaneCrumb {
  const home = viewCrumb(homeOf(notes, note));
  if (home.id !== "view:library") return home;
  if (inOtherFolder(note.path)) return { ...home, label: note.path.slice(0, note.path.lastIndexOf("/")), icon: <IconOrEmoji icon={lineIcon("folder-open")} /> };
  return note.kind === "page" || note.kind === "project" ? pagesCrumb() : home;
}

/** The list of pages and projects, as the sidebar names it. */
const pagesCrumb = (): PaneCrumb => ({ ...viewCrumb("library"), label: "Pages", icon: <IconOrEmoji icon={lineIcon("page")} /> });

/** The pages and projects `note` is in, and itself: the way down to what lies in it. */
const wayInto = (notes: readonly NoteMeta[], note: NoteMeta): PaneCrumb[] => [...ancestors(notes, note), note].map((n) => noteCrumb(notes, n));

/** The way down to a page, and the page: what it is in, or the view it is found in. Home is at the top. */
export function pagePath(notes: readonly NoteMeta[], note: NoteMeta): PaneCrumb[] {
  const way = wayInto(notes, note);
  return way.length > 1 || isHomePath(notes, note.path) ? way : [homeCrumb(notes, note), ...way];
}

/** Every part of the way to `place`, in a tab that came there by `back`. */
export function usePath(place: Place, parts: PaneBarParts | undefined, back: readonly Step[] = []): PaneCrumb[] {
  const { view, path } = place;
  const notes = useWorkspace((s) => s.notes);
  const boards = useBoards((s) => (view === "boards" ? s.list : null));
  const decks = useDecks((s) => (view === "slides" ? s.list : null));
  const source = useSourceTitle(view === "highlights" ? (path ?? "") : "");
  const today = useToday();
  const heldIn = useHeldIn(place, back);

  if (view === "page") {
    const note = path ? noteAt(notes, path) : undefined;
    if (note) return pagePath(notes, note);
    // A page not made yet says where it will be, as it does once it is.
    const spec = draftSpec(path);
    const holder = spec?.parent ? noteAt(notes, spec.parent) : spec?.project ? projects(notes).find((p) => p.project === spec.project) : undefined;
    const label = isDraft(path) ? "New page" : withoutPageEnding(path?.split("/").pop() ?? "") || "Page";
    return [...(holder ? wayInto(notes, holder) : spec?.kind === "page" ? [pagesCrumb()] : []), { id: "page", label }];
  }
  const top: PaneCrumb = { ...viewCrumb(view), count: parts?.count };
  const here = (label: string, icon?: string): PaneCrumb[] => [
    top,
    { id: path ?? label, label, icon: icon ? <IconOrEmoji icon={icon} /> : undefined, siblings: siblings(label, () => placesBeside(place), path ?? "") },
  ];
  if (view === "journal") {
    const label = longDay(dayOfPath(path, today));
    const project = projectOfView(place, notes);
    // A project's day is under the project, as everything in it is.
    return [...(project ? wayInto(notes, project) : [top]), { id: path ?? label, label, siblings: siblings(label, () => placesBeside(place), pageOfPlace(place, today)) }];
  }
  if (parts?.path?.length) return [{ ...top, named: path === undefined }, ...parts.path];
  /** The way to a file that is no page: the page it stands in, else the project it is in, else the view that lists it. */
  const wayTo = (at: string): PaneCrumb[] => {
    if (heldIn) return pagePath(notes, heldIn);
    const folder = projectOfPath(at);
    const project = folder ? projects(notes).find((p) => p.project === folder) : undefined;
    return project ? wayInto(notes, project) : [top];
  };
  if (path && isDiagramPath(path)) return [...wayTo(path), ...here(titleOfPath(path)).slice(1)];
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
    return [...wayTo(path), ...through, board!];
  }
  if (path && decks) return [...wayTo(path), ...here(deckTitle(decks, path), lineIcon("present")).slice(1)];
  if (path && view === "tags") {
    // The count is of the tag's pages, so it stands at the tag.
    const tag = { ...here(path, lineIcon("tag"))[1]!, count: parts?.count };
    return [...(heldIn ? pagePath(notes, heldIn) : [{ ...top, count: undefined }]), tag];
  }
  if (path && view === "highlights") return here(source, lineIcon("book"));
  if (path && view === "overview") {
    // Its tasks, its board and its other views are the project: the way to it is that of its page.
    const project = noteAt(notes, path);
    return project ? pagePath(notes, project) : here("Project overview");
  }
  if (path && view === "graph") {
    const page = noteAt(notes, path);
    if (page) return here(titleOf(page), iconOf(page));
  }
  return [top];
}
