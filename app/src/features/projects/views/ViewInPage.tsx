// A project's view as a block inside a page (`![[Trip#view:Board]]`): the same view
// as the project's own tab of that name, and what is changed here is changed there.

import "./in-page.css";

import { lazy, Suspense, useState } from "react";

import type { NoteMeta, TagView } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { changeFixed, FIXED_TABS, replaceTable, viewNamed } from "../overview/overview";
import { useSavedOverview } from "../overview/overview-actions";

const ProjectView = lazy(() => import("./ProjectView").then((m) => ({ default: m.ProjectView })));
const ProjectTasks = lazy(() => import("../tasks/ProjectTasks").then((m) => ({ default: m.ProjectTasks })));

/** The project's pages, the last changed first. */
const PAGES: TagView = { name: "Pages", type: "list", scope: "project", of: "pages", filter: [{ key: "type", op: "is", value: "page" }], sort: [{ key: "updated", dir: "desc" }] };

/** `find` looks up the project's page as the list of notes stands now. */
export function ViewInPage({ find, name }: { find: () => NoteMeta | undefined; name: string }) {
  const project = useWorkspace(() => find());
  if (!project) return <p className="kasten-embed-note">This page is in no project, so there is no “{name}” to show.</p>;
  return (
    <Suspense fallback={null}>
      <Shown key={project.path} project={project} name={name} />
    </Suspense>
  );
}

function Shown({ project, name }: { project: NoteMeta; name: string }) {
  const [overview, save] = useSavedOverview(project);
  const [pages, setPages] = useState(PAGES);
  const wanted = name.toLowerCase();
  if (wanted === "tasks") {
    return (
      <div className="kasten-view-in-page is-tasks">
        <ProjectTasks project={project} inPage />
      </div>
    );
  }
  const view = wanted === "pages" ? pages : viewNamed(overview, name);
  if (!view) return <p className="kasten-embed-note">This project has no view called “{name}”.</p>;
  const change = (next: TagView) => {
    const tab = FIXED_TABS.find((t) => t === view.tab);
    if (wanted === "pages") setPages(next);
    else void save(tab ? changeFixed(overview, tab, next) : replaceTable(overview, view.name, next));
  };
  return (
    <div className={`kasten-view-in-page is-${view.type}`}>
      <ProjectView project={project} view={view} onChange={change} inPage />
    </div>
  );
}
