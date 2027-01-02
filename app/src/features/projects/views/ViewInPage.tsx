// A project's view as a block inside a page (`![[Trip#view:Board]]`): the same view
// as the project's own tab of that name, and what is changed here is changed there.
// `![[#view:Today]]` is a part of Home in the same way.

import { lazyNow } from "../../../lib/lazy-now";
import type { NoteMeta, TagView } from "../../../lib/vault/types";
import type { HomePartId } from "../../home/parts";
import { useWorkspace } from "../../workspace/store";
import { changeFixed, FIXED_TABS, replaceTable, viewNamed } from "../overview/overview";
import { useSavedOverview } from "../overview/overview-actions";

const ProjectView = lazyNow(() => import("./ProjectView").then((m) => m.ProjectView));
const ProjectTasks = lazyNow(() => import("../tasks/ProjectTasks").then((m) => m.ProjectTasks));
/** Fetched ahead where the page that opens is Home. */
export const HomePart = lazyNow(() => import("../../home/HomePart").then((m) => m.HomePart));

/** `find` looks up the project's page, and `part` the part of Home it is, as the list of notes stands now. `page` is the page it stands on. */
export function ViewInPage({ find, part, name, page = "" }: { find: () => NoteMeta | undefined; part?: () => HomePartId | null; name: string; page?: string }) {
  const home = useWorkspace(() => part?.() ?? null);
  const project = useWorkspace(() => find());
  if (home) return <HomePart key={home} id={home} page={page} />;
  if (!project) return <p className="kasten-embed-note">This page is in no project, so there is no “{name}” to show.</p>;
  return (
    <Shown key={project.path} project={project} name={name} />
  );
}

function Shown({ project, name }: { project: NoteMeta; name: string }) {
  const [overview, save] = useSavedOverview(project);
  const wanted = name.toLowerCase();
  if (wanted === "tasks") return <ProjectTasks project={project} inPage />;
  const view = viewNamed(overview, name);
  if (!view) return <p className="kasten-embed-note">This project has no view called “{name}”.</p>;
  const change = (next: TagView) => {
    const tab = FIXED_TABS.find((t) => t === view.tab);
    void save(tab ? changeFixed(overview, tab, next) : replaceTable(overview, view.name, next));
  };
  return <ProjectView project={project} view={view} onChange={change} inPage />;
}
