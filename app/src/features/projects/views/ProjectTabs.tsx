// The row of tabs a project has everywhere: on its page (Overview), and over
// its tasks, board, timeline, pages, journal and the views that were added. The row
// stands at the same height and the same edge in all of them, so going from
// one to the next only changes what is under it. A page with pages in it that
// is no project yet has the same row, and becomes one as another tab is opened.

import "./views.css";

import { useCallback, useEffect, useMemo, useRef } from "react";

import type { NoteMeta } from "../../../lib/vault/types";
import { Menu } from "../../../shell/Menu";
import { Icon } from "../../../ui/Icon";
import { Tabs, type TabItem } from "../../../ui/Tabs";
import { asProject } from "../../workspace/as-project";
import { titleOf } from "../../workspace/names";
import { capturesOf } from "../overview/items";
import { openProjectTab, tableTab } from "../overview/open";
import { readOverview } from "../overview/overview";
import { useWorkspace } from "../../workspace/store";
import { addViewItems } from "./add-view";
import { TabsEnd } from "./TabsEnd";

/** How many captures there are to show for the project in `folder`, none without one; counted again only when the notes changed. */
function useCaptures(folder: string | null): number {
  const count = useMemo(() => {
    let of: readonly NoteMeta[] | null = null;
    let found = 0;
    return (notes: readonly NoteMeta[]) => {
      if (folder && notes !== of) {
        of = notes;
        const { filed, unfiled } = capturesOf(notes, folder);
        found = filed.length + unfiled.length;
      }
      return found;
    };
  }, [folder]);
  return useWorkspace((s) => count(s.notes));
}

/** The tab chosen a moment ago, in another view than the one that draws it now: it keeps the keyboard. */
let chosen: { project: string; tab: string; at: number } | null = null;
const CHOSEN_MS = 3000;

export function ProjectTabs({ project, current }: { project: NoteMeta; current: string }) {
  const root = useRef<HTMLDivElement>(null);
  const saved = project.props.overview;
  const captures = useCaptures(project.project);
  // The graph has a tab only while it is open.
  const graph = current === "graph";
  const tabs = useMemo<TabItem<string>[]>(
    () => [
      { value: "page", label: "Overview" },
      { value: "tasks", label: "Tasks" },
      { value: "board", label: "Board" },
      { value: "timeline", label: "Timeline" },
      { value: "all", label: "Pages" },
      { value: "journal", label: "Journal" },
      ...(captures > 0 || current === "captures" ? [{ value: "captures", label: "Captures", ...(captures > 0 ? { count: captures } : {}) }] : []),
      ...(graph ? [{ value: "graph", label: "Graph" }] : []),
      ...readOverview({ overview: saved }).tables.map((t) => ({ value: tableTab(t.name), label: t.name })),
    ],
    [saved, captures, current, graph],
  );
  const choose = useCallback(
    (tab: string) => {
      if (tab === current) return;
      asProject(project, (at) => {
        chosen = { project: at.path, tab, at: Date.now() };
        openProjectTab(at, tab);
      });
    },
    [current, project],
  );
  // The tab that was pressed keeps the keyboard, so the arrows go on from it, also where it is drawn by another view.
  useEffect(() => {
    const now = chosen;
    if (!now || now.project !== project.path || now.tab !== current) return;
    chosen = null;
    const tab = root.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    tab?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    if (Date.now() - now.at < CHOSEN_MS) tab?.focus({ preventScroll: true });
  }, [current, project.path]);
  return (
    <div ref={root} className="ui-tabrow kasten-project-tabs">
      <Tabs label={`Views of ${titleOf(project)}`} value={current} tabs={tabs} onChange={choose} />
      <Menu label="Add view" align="left" buttonClass="ui-icon-btn is-sm" items={addViewItems(project)}>
        <Icon name="plus" className="size-3.5" />
      </Menu>
      <div className="kasten-project-tabs-end">
        <TabsEnd project={project} />
      </div>
    </div>
  );
}
