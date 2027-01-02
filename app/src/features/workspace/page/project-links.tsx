// What a page's editor knows of its project's views, for `![[Trip#view:Board]]`
// and the slash menu: which there are, drawing one live in the page, and
// opening one in its project. The parts of Home are shown the same way
// (`![[#view:Today]]`), and offered on the page that is Home.

import { createRoot } from "react-dom/client";

import { lazyNow } from "../../../lib/lazy-now";
import type { NoteMeta } from "../../../lib/vault/types";
import { ViewBoundary } from "../../../ui/ViewBoundary";
import { HOME_PARTS, partLink, type HomePartId } from "../../home/parts";
import type { LinkProvider, ProjectViewLink } from "../../pages/editor/links";
import { viewLink } from "../../pages/editor/project-view";
import { FIXED_TABS, readOverview } from "../../projects/overview/overview";
import { openProjectTab, projectPageOf } from "../../projects/overview/open";
import { isTaskList, partMeant } from "../../projects/overview/view-meant";
import { isHomePath } from "../home-page";
import { HOME } from "../layout";
import { titleOf } from "../names";
import { howFromName, useWorkspace } from "../store";
import { noteAt } from "../tree";
import { linkedNote, pageLinks } from "./page-links";

const views = () => import("../../projects/views/ViewInPage");
const ViewInPage = lazyNow(() => views().then((m) => m.ViewInPage));
/** With the page that is Home comes what draws its parts, so that they stand in it as it opens. */
const fetchParts = () => void views().then((m) => m.HomePart.load()).catch(() => {}); // What fails is asked for again as it is drawn, which says so.

const ICONS: Record<string, string> = { table: "icon:table", kanban: "icon:kanban", timeline: "icon:calendar-days", calendar: "icon:calendar", gallery: "icon:gallery", list: "icon:list" };

/** The views every project has. */
const USUAL: readonly (Omit<ProjectViewLink, "value"> & { name: string })[] = [
  { name: "Tasks", label: "Project tasks", icon: "icon:tasks", description: "This project's tasks and to-dos.", keywords: ["tasks", "to-dos", "todo", "project"] },
  { name: "Board", label: "Project board", icon: "icon:kanban", description: "This project's tasks by status.", keywords: ["board", "kanban", "status", "project"] },
  { name: "Timeline", label: "Project timeline", icon: "icon:calendar-days", description: "This project's dates along the calendar.", keywords: ["timeline", "gantt", "dates", "project"] },
  { name: "Pages", label: "Project pages", icon: "icon:page", description: "This project's pages, the last changed first.", keywords: ["pages", "list", "project"] },
];

/** The tab of the project that shows the view called `name`. */
export function tabOfView(name: string): string {
  const wanted = name.trim().toLowerCase();
  if (wanted === "pages") return "all";
  return isTaskList(name) || FIXED_TABS.some((tab) => tab === wanted) ? wanted : `table:${name.trim()}`;
}

/** The parts of Home as its page's slash menu offers them. */
const homeParts = (): ProjectViewLink[] => HOME_PARTS.map((part) => ({ value: partLink(part), label: part.label, icon: `icon:${part.icon}`, description: part.hint, keywords: ["home", "part", part.id], home: true }));

/** `page` is where the page the editor shows is now. */
export function projectLinks(page: () => string): Required<Pick<LinkProvider, "projectViews" | "isHomePart" | "mountProjectView" | "openProjectView">> {
  const named = (target: string): NoteMeta | undefined => (target ? linkedNote(page(), target) : noteAt(useWorkspace.getState().notes, page()));
  /** The page of the project a link means: the one it names, else the one this page is in. */
  const find = (target: string): NoteMeta | undefined => projectPageOf(useWorkspace.getState().notes, named(target));
  const part = (target: string, name: string): HomePartId | null => partMeant(useWorkspace.getState().notes, named(target), target !== "", name)?.id ?? null;
  if (isHomePath(useWorkspace.getState().notes, page())) fetchParts();
  return {
    projectViews: () => {
      const home = isHomePath(useWorkspace.getState().notes, page()) ? homeParts() : [];
      const project = find("");
      if (!project) return home;
      const link = pageLinks(page).linkText?.({ title: titleOf(project), icon: "", path: project.path }) ?? titleOf(project);
      return [
        ...home,
        ...USUAL.map(({ name, ...rest }) => ({ ...rest, value: viewLink(link, name) })),
        ...readOverview(project.props).tables.map((view) => ({ value: viewLink(link, view.name), label: view.name, icon: ICONS[view.type] ?? "icon:table", description: "A view of this project.", keywords: ["view", "project", view.type] })),
      ];
    },
    isHomePart: (target, name) => part(target, name) !== null,
    mountProjectView: (host, target, name) => {
      const root = createRoot(host);
      root.render(
        <ViewBoundary place={`${target}#${name}`}>
          <ViewInPage find={() => find(target)} part={() => part(target, name)} name={name} page={page()} />
        </ViewBoundary>,
      );
      return () => root.unmount();
    },
    openProjectView: (target, name, how) => {
      if (part(target, name)) return useWorkspace.getState().go(HOME, howFromName(how ?? "here"));
      const project = find(target);
      if (project) openProjectTab(project, tabOfView(name), howFromName(how ?? "here"));
    },
  };
}
