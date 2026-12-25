// A project's overview as a side peek: over the view at hand, with the frame
// of the page peek (shell/peek). It goes to the panel or to full size from its
// bar. Links open in the main view and leave it where it is.

import "../../../shell/peek/peek.css";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

import { useLeaveGhost } from "../../../lib/presence";
import type { NoteMeta } from "../../../lib/vault/types";
import { IconButton } from "../../../ui/Button";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { openLayer } from "../../../ui/layers";
import { focusMovedOn, placeOf, returnTo } from "../../../ui/place";
import { boxOf } from "../../browser/bounds";
import { useOccludes } from "../../browser/occlusion";
import { usePeek } from "../../peek/store";
import { iconOf, titleOf } from "../../workspace/names";
import { isStepButton } from "../../workspace/step";
import { howFrom, useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { openProjectIn } from "./open";
import { useProjectSide } from "./side";
import { CustomizeOverview, OverviewColumn } from "./ProjectPanel";

/** It slides out in this long, as the page peek does. */
const EXIT_MS = 140;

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
  const side = useRef<HTMLElement>(null);
  const { close } = useProjectSide.getState();
  useLeaveGhost(side, EXIT_MS, true);
  // A web page's native window would sit over it.
  useOccludes(true, () => (side.current ? boxOf(side.current.getBoundingClientRect()) : null));

  // The focus moves in as it opens, and back to where it was as it closes.
  useEffect(() => {
    const root = side.current;
    const back = placeOf(document.activeElement);
    root?.focus({ preventScroll: true });
    return () => {
      if (!focusMovedOn(root)) returnTo(back);
    };
  }, []);

  useEffect(() => {
    const layer = openLayer();
    const onDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      // A press that is itself a step back or forward goes through the pages under it.
      if (isStepButton(event.button) || target?.closest?.("[data-steps]")) return;
      if (target?.closest?.("[data-peek-closes]")) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && layer.isTop()) close();
    };
    // A page peek takes its place: there is never one over the other.
    const stop = usePeek.subscribe((now) => now.peek !== null && close());
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      layer.close();
      stop();
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [close]);

  return createPortal(
    <aside ref={side} tabIndex={-1} className="kasten-peek-side kasten-projpanel-side" role="dialog" aria-label={`Overview of ${titleOf(project)}`}>
      <header className="kasten-peek-head">
        <IconButton icon="expand" size="sm" label="Open full size" onClick={(event) => openProjectIn(project, "full", howFrom(event))} />
        <IconButton icon="panel" size="sm" label="Open in the panel" onClick={() => openProjectIn(project, "panel")} />
        <button type="button" className="kasten-peek-title kasten-projpanel-name" title="Open the project's page" onClick={(event) => useWorkspace.getState().openPath(project.path, howFrom(event))}>
          <IconOrEmoji icon={iconOf(project)} />
          <span>{titleOf(project)}</span>
        </button>
        <CustomizeOverview project={project} />
        <IconButton icon="close" size="sm" label="Close" onClick={close} />
      </header>
      <div className="kasten-projpanel kasten-projpanel-scroll">
        <OverviewColumn project={project} />
      </div>
    </aside>,
    document.body,
  );
}
