// A project's overview as a side peek: over the view at hand, with the frame
// of the page peek (shell/peek). It goes to the panel or to full size from its
// bar. Links open in the main view and leave it where it is.

import { useEffect } from "react";

import type { NoteMeta } from "../../../lib/vault/types";
import { IconButton } from "../../../ui/Button";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { iconOf, titleOf } from "../../workspace/names";
import { howFrom, useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { openProjectIn } from "./open";
import { useProjectSide } from "./side";
import { CustomizeOverview, OverviewColumn } from "./ProjectPanel";
import { SideFrame } from "./SideFrame";

export default function ProjectSide() {
  const path = useProjectSide((s) => s.path);
  const project = useWorkspace((s) => (path === null ? undefined : noteAt(s.notes, path)));
  // Its project was moved to the trash, or the vault is another.
  const gone = path !== null && !project;
  useEffect(() => {
    if (gone) useProjectSide.getState().close();
  }, [gone]);
  return project ? <Side project={project} /> : null;
}

function Side({ project }: { project: NoteMeta }) {
  const { close } = useProjectSide.getState();
  return (
    <SideFrame
      label={`Overview of ${titleOf(project)}`}
      onClose={close}
      bar={
        <>
          <IconButton icon="expand" size="sm" label="Open full size" onClick={(event) => openProjectIn(project, "full", howFrom(event))} />
          <IconButton icon="panel" size="sm" label="Open in the panel" onClick={() => openProjectIn(project, "panel")} />
          <button type="button" className="kasten-peek-title kasten-projpanel-name" title="Open the project's page" onClick={(event) => useWorkspace.getState().openPath(project.path, howFrom(event))}>
            <IconOrEmoji icon={iconOf(project)} />
            <span>{titleOf(project)}</span>
          </button>
          <CustomizeOverview project={project} />
          <IconButton icon="close" size="sm" label="Close" onClick={close} />
        </>
      }
    >
      <OverviewColumn project={project} />
    </SideFrame>
  );
}
