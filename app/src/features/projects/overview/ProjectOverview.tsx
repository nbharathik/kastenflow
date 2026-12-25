// A project seen through its views: its tasks, board, timeline and pages, its
// captures and graph, and the views that were added to it, each a tab in the
// row that the project's own page has too (Overview, the first tab). What was
// added, and how Board and Timeline were changed, is kept in the project
// page's `overview` property.

import "../../dashboard/dashboard.css";
import "./overview.css";

import { lazy, Suspense, useCallback, useMemo } from "react";

import type { GraphScope, NoteMeta, TagView } from "../../../lib/vault/types";
import { Menu, type MenuEntry } from "../../../shell/Menu";
import { useSmartAvailable } from "../../smart/availability";
import { STARTERS } from "../../smart/author/starter-list";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { ViewFrame } from "../../../ui/ViewFrame";
import { Wait } from "../../../ui/Wait";
import { startNewBoard, useBoards } from "../../boards/store";
import { PinnedSlot } from "../../collections/PinnedSlot";
import { useFullScreen } from "../../graph/use-full-screen";
import { startNewDeck, useDecks } from "../../slides/store";
import { titleOf } from "../../workspace/names";
import { ResumeWorkspace } from "../../workspace/ResumeWorkspace";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { ProjectReviewMenu } from "../../review-screens/project/ProjectReviewMenu";
import { openLayoutPicker } from "../layouts/request";
import { openProjectIn } from "../panel/open";
import { ProjectStateMenu } from "../state/StateChips";
import { AllTab } from "./AllTab";
import { CapturesTab } from "./CapturesTab";
import { ProjectTasks } from "../tasks/ProjectTasks";
import { ProjectTabs } from "../views/ProjectTabs";
import { ProjectView } from "../views/ProjectView";
import { newDiagram } from "../../diagrams/actions";
import { addTable, changeFixed, FIXED_TABS, fixedView, MAX_TABLES, overviewProp, readOverview, removeTable, replaceTable, type Overview } from "./overview";
import { useSavedOverview } from "./overview-actions";
import { openProjectTab, tableTab } from "./open";
import { useOverviewPrefs } from "./overview-prefs";
import { TableTab } from "./TableTab";

const GraphView = lazy(() => import("../../graph/GraphView").then((m) => ({ default: m.GraphView })));

const TABLE = tableTab("");
const TABS = ["all", "tasks", "board", "timeline", "captures", "graph"];

export function ProjectOverview({ path }: { path: string }) {
  const project = useWorkspace((s) => noteAt(s.notes, path));
  if (!project || project.kind !== "project" || !project.project) {
    return (
      <div className="kasten-overview">
        <p className="kasten-overview-empty">This project could not be found. It may have been moved or put in the trash.</p>
        <div className="mt-3 flex justify-center">
          <Button onClick={() => useWorkspace.getState().go({ view: "home" })}>Go home</Button>
        </div>
      </div>
    );
  }
  return <Loaded path={path} />;
}

function Loaded({ path }: { path: string }) {
  const notes = useWorkspace((s) => s.notes);
  const boards = useBoards((s) => s.list);
  const decks = useDecks((s) => s.list);
  const project = noteAt(notes, path)!;
  const folder = project.project!;
  const title = titleOf(project);
  const [overview, save] = useSavedOverview(project);
  const [prefs] = useOverviewPrefs(folder);
  const full = useFullScreen();

  // A saved tab that is gone (a view deleted elsewhere) falls back to Pages.
  const table = prefs.tab.startsWith(TABLE) ? overview.tables.find((t) => t.name === prefs.tab.slice(TABLE.length)) : undefined;
  const current = table || TABS.includes(prefs.tab) ? prefs.tab : "all";
  const fixed = FIXED_TABS.find((t) => t === current);

  /** Saves the views, and goes to the one called `then`. */
  const changeTables = (next: Overview, then?: string) => {
    void save(next);
    if (then) openProjectTab(project, tableTab(then));
  };
  const changeTable = (current: TagView, next: TagView) => {
    const after = replaceTable(overview, current.name, next);
    const at = overview.tables.findIndex((t) => t.name === current.name);
    // A rename keeps the name unique, so the tab to show is what the view ended up called.
    const name = after.tables[at]?.name;
    if (name === undefined || name === current.name) return changeTables(after);
    // The pages that show the view name it: they follow, in the same change.
    void save(after, undefined, (page, value) => import("./rename-view").then((m) => m.writeRenamed(page, value, current.name, name)));
    openProjectTab(project, tableTab(name));
  };
  const duplicate = (of: TagView) => {
    const next = addTable(overview, { ...of, name: `${of.name} copy` });
    if (next === overview) return useWorkspace.getState().toast(`A project keeps up to ${MAX_TABLES} views of its own. Delete one first.`);
    changeTables(next, next.tables.at(-1)!.name);
  };
  /** Whether the saved views are these: an Undo puts back the whole list, so only while nothing else changed it. */
  const sameTables = (was: Overview) => {
    const now = useWorkspace.getState().notes.find((n) => n.path === path);
    return now !== undefined && JSON.stringify(overviewProp(readOverview(now.props))) === JSON.stringify(overviewProp(was));
  };
  const deleteTable = (name: string) => {
    const before = overview;
    changeTables(removeTable(overview, name));
    openProjectTab(project, "all");
    useWorkspace.getState().toast(`Deleted the view “${name}”`, { label: "Undo", run: (say) => save(before, say), fits: () => sameTables(removeTable(before, name)) });
  };

  const aside = useMemo(
    () => (
      <>
        <ProjectStateMenu project={project} />
        <ProjectReviewMenu project={project} />
      </>
    ),
    [project],
  );
  const { on, toggle } = full;
  const actions = useMemo(() => [{ id: "full", label: on ? "Leave full window" : "Full window", icon: on ? ("shrink" as const) : ("expand" as const), active: on, onSelect: toggle }], [on, toggle]);
  const more = useMemo<MenuEntry[]>(
    () => [
      { label: "Show in the panel", icon: <Icon name="panel" className="size-4" />, onSelect: () => openProjectIn(project, "panel") },
      { label: "Show in a side peek", icon: <Icon name="peek-side" className="size-4" />, onSelect: () => openProjectIn(project, "side") },
      { label: "Change layout…", icon: <Icon name="layout" className="size-4" />, onSelect: () => void openLayoutPicker(project) },
    ],
    [project],
  );
  const scope = useMemo<GraphScope>(() => ({ kind: "project", path: folder }), [folder]);

  return (
    <ViewFrame title={`${title}: overview`} width="full" aside={aside} actions={actions} more={more}>
      <div className="kasten-overview">
        <ProjectTabs project={project} current={current} end={<End project={project} folder={folder} />} />
        <section role="tabpanel" aria-label={table?.name ?? { all: "Pages", tasks: "Tasks", board: "Board", timeline: "Timeline", captures: "Captures", graph: "Graph" }[current]} className="kasten-overview-body" data-tab={current} data-keep-scroll={`overview ${current}`}>
          {current === "all" && <PinnedSlot scope={{ kind: "project", folder }} />}
          {current === "all" && <AllTab folder={folder} notes={notes} boards={boards} decks={decks} />}
          {current === "captures" && <CapturesTab folder={folder} projectTitle={title} notes={notes} />}
          {current === "tasks" && <ProjectTasks project={project} />}
          {fixed && <ProjectView key={fixed} project={project} view={fixedView(overview, fixed)} onChange={(next) => void save(changeFixed(overview, fixed, next))} />}
          {current === "graph" && (
            <div className="kasten-overview-graph">
              <Suspense fallback={<Wait view label="Opening the graph" />}>
                <GraphView scope={scope} embedded />
              </Suspense>
            </div>
          )}
          {table && <TableTab key={table.name} table={table} project={project} onChange={(next) => changeTable(table, next)} onDuplicate={() => duplicate(table)} onDelete={() => deleteTable(table.name)} />}
        </section>
      </div>
    </ViewFrame>
  );
}

/** At the end of the row: a new thing in this project, and the tabs that were saved for it. */
function End({ project, folder }: { project: NoteMeta; folder: string }) {
  const smartOn = useSmartAvailable(folder);
  const items = useCallback(
    (): MenuEntry[] => [
      { label: "New page", icon: <Icon name="compose" className="size-4" />, onSelect: () => useWorkspace.getState().newPage({ project: folder }, "tab") },
      { label: "New card", icon: <Icon name="card" className="size-4" />, onSelect: () => useWorkspace.getState().newPage({ kind: "card", project: folder }, "tab") },
      { label: "New whiteboard", icon: <Icon name="board" className="size-4" />, onSelect: () => startNewBoard(folder, "tab") },
      { label: "New deck", icon: <Icon name="present" className="size-4" />, onSelect: () => startNewDeck(folder, "tab") },
      { label: "New diagram", icon: <Icon name="diagram" className="size-4" />, onSelect: () => void newDiagram({ project: folder, how: "tab" }) },
      // Only where smart pages are on: this project's own choice, else the vault's plugin.
      ...(smartOn
        ? [
            {
              label: "New smart page",
              icon: <Icon name="code" className="size-4" />,
              submenu: STARTERS.map((starter) => ({ label: starter.name, icon: <Icon name="code" className="size-4" />, onSelect: () => void import("../../smart/author/flows").then((m) => m.newSmartPage(starter.id, undefined, folder)) })),
            },
          ]
        : []),
    ],
    [folder, smartOn],
  );
  return (
    <>
      <ResumeWorkspace folder={folder} size="sm" />
      <Menu label="New in this project" items={items()} buttonClass="ui-btn is-sm">
        <Icon name="plus" className="size-3.5" />
        New
        <span className="sr-only"> in {titleOf(project)}</span>
      </Menu>
    </>
  );
}
