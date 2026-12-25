// A project's overview in one narrow column: the sections the person chose for
// it, beside a page of the project (the panel's Project tab) or over any view
// (the side peek). The project's page keeps its own choice of the same
// sections. Loaded when it is first opened.

import "../../dashboard/dashboard.css";
import "./overview-panel.css";

import { useLayoutEffect, useRef } from "react";

import type { NoteMeta } from "../../../lib/vault/types";
import { IconButton } from "../../../ui/Button";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { Customize } from "../../dashboard/Customize";
import { DashEmpty } from "../../dashboard/DashCard";
import { iconOf, titleOf } from "../../workspace/names";
import { howFrom, useWorkspace } from "../../workspace/store";
import { PROJECT_SECTIONS } from "../home";
import { ProjectSection } from "../ProjectSections";
import { savePanel } from "./actions";
import { PANEL_DEFAULT, panelSections } from "./choice";
import { openProjectIn } from "./open";
import { OpenPage } from "./open-page";

/** The sections, one under the other. */
export function OverviewColumn({ project }: { project: NoteMeta }) {
  const folder = project.project ?? "";
  const sections = panelSections(project.props);
  if (sections.length === 0) return <DashEmpty>No sections are on. Customize turns some on.</DashEmpty>;
  return (
    <div className="kasten-projpanel-column">
      {sections.map((id) => (
        <div key={id} data-section={id}>
          <ProjectSection id={id} project={project} folder={folder} />
        </div>
      ))}
    </div>
  );
}

/** Turns the sections on and off and puts them in order, for this project wherever its overview is beside a page. */
export function CustomizeOverview({ project }: { project: NoteMeta }) {
  return <Customize label="Project overview" defs={PROJECT_SECTIONS} sections={panelSections(project.props)} defaults={PANEL_DEFAULT} onChange={(sections) => void savePanel(project, sections)} />;
}

/** How far each project's overview was scrolled: another page of the project draws the panel anew. */
const scrolled = new Map<string, number>();

/** The Project tab of the panel beside `page`. */
export default function ProjectPanel({ project, page }: { project: NoteMeta; page: string }) {
  const box = useRef<HTMLDivElement>(null);
  const { path } = project;
  useLayoutEffect(() => {
    const scroller = box.current?.closest<HTMLElement>(".kasten-panel-body");
    if (!scroller) return;
    scroller.scrollTop = scrolled.get(path) ?? 0;
    const keep = () => void scrolled.set(path, scroller.scrollTop);
    scroller.addEventListener("scroll", keep, { passive: true });
    return () => scroller.removeEventListener("scroll", keep);
  }, [path]);
  return (
    <OpenPage.Provider value={page}>
      <div ref={box} className="kasten-projpanel">
        <header className="kasten-projpanel-head">
          <button type="button" className="kasten-projpanel-name" title="Open the project's page" onClick={(event) => useWorkspace.getState().openPath(path, howFrom(event))}>
            <IconOrEmoji icon={iconOf(project)} />
            <span>{titleOf(project)}</span>
          </button>
          <IconButton icon="peek-side" size="sm" label="Open in a side peek" onClick={() => openProjectIn(project, "side")} />
          <IconButton icon="expand" size="sm" label="Open full size" onClick={(event) => openProjectIn(project, "full", howFrom(event))} />
          <CustomizeOverview project={project} />
        </header>
        <OverviewColumn project={project} />
      </div>
    </OpenPage.Provider>
  );
}
