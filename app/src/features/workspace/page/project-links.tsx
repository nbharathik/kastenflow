// What a page's editor knows of its project's views, for `![[Trip#view:Board]]`
// and the slash menu: which there are, drawing one live in the page, and
// opening one in its project.

import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";

import type { NoteMeta } from "../../../lib/vault/types";
import { ViewBoundary } from "../../../ui/ViewBoundary";
import type { LinkProvider, ProjectViewLink } from "../../pages/editor/links";
import { viewLink } from "../../pages/editor/project-view";
import { FIXED_TABS, readOverview } from "../../projects/overview/overview";
import { openProjectTab, projectPageOf } from "../../projects/overview/open";
import { titleOf } from "../names";
import { howFromName, useWorkspace } from "../store";
import { noteAt } from "../tree";
import { linkedNote, pageLinks } from "./page-links";

const ViewInPage = lazy(() => import("../../projects/views/ViewInPage").then((m) => ({ default: m.ViewInPage })));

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
  if (wanted === "tasks" || FIXED_TABS.some((tab) => tab === wanted)) return wanted;
  return wanted === "pages" ? "all" : `table:${name.trim()}`;
}

/** `page` is where the page the editor shows is now. */
export function projectLinks(page: () => string): Required<Pick<LinkProvider, "projectViews" | "mountProjectView" | "openProjectView">> {
  /** The page of the project a link means: the one it names, else the one this page is in. */
  const find = (target: string): NoteMeta | undefined => {
    const { notes } = useWorkspace.getState();
    return projectPageOf(notes, target ? linkedNote(page(), target) : noteAt(notes, page()));
  };
  return {
    projectViews: () => {
      const project = find("");
      if (!project) return [];
      const link = pageLinks(page).linkText?.({ title: titleOf(project), icon: "", path: project.path }) ?? titleOf(project);
      return [
        ...USUAL.map(({ name, ...rest }) => ({ ...rest, value: viewLink(link, name) })),
        ...readOverview(project.props).tables.map((view) => ({ value: viewLink(link, view.name), label: view.name, icon: ICONS[view.type] ?? "icon:table", description: "A view of this project.", keywords: ["view", "project", view.type] })),
      ];
    },
    mountProjectView: (host, target, name) => {
      const root = createRoot(host);
      root.render(
        <ViewBoundary place={`${target}#${name}`}>
          <Suspense fallback={null}>
            <ViewInPage find={() => find(target)} name={name} />
          </Suspense>
        </ViewBoundary>,
      );
      return () => root.unmount();
    },
    openProjectView: (target, name, how) => {
      const project = find(target);
      if (project) openProjectTab(project, tabOfView(name), howFromName(how ?? "here"));
    },
  };
}
