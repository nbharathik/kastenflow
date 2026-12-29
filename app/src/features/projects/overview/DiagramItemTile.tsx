// A diagram in the gallery of everything in a project: its picture on top, as
// a whiteboard's sketch is (dashboard/NoteTiles.tsx). The picture is read when
// the tile comes near the screen, so a long gallery opens at once.

import { useEffect, useRef, useState } from "react";

import { relativeTime } from "../../../lib/dates";
import type { DiagramInfo } from "../../../lib/vault/types";
import { openMenuHandlers } from "../../../shell/open-menu";
import { lineIcon } from "../../../ui/glyph";
import { Icon } from "../../../ui/Icon";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { DiagramImage } from "../../diagrams/DiagramImage";
import { howFrom, useWorkspace } from "../../workspace/store";

export function DiagramItemTile({ diagram }: { diagram: DiagramInfo }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (near || !ref.current) return;
    const watch = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "200px" });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [near]);
  const detail = diagram.problem ? "Cannot be read" : `Diagram · ${relativeTime(diagram.modified)}`;
  return (
    <button ref={ref} type="button" onClick={(event) => useWorkspace.getState().openPath(diagram.path, howFrom(event))} {...openMenuHandlers(diagram.path)} className="kasten-tile is-board">
      <span className="kasten-tile-sketch kasten-overview-diagram" aria-hidden="true">
        {near && <DiagramImage path={diagram.path} alt="" fallback={<Icon name="diagram" className="size-8 text-muted" />} />}
      </span>
      <span className="kasten-tile-body">
        <span className="kasten-tile-title">
          <IconOrEmoji icon={lineIcon("diagram")} /> {diagram.title}
        </span>
        <span className="kasten-tile-detail">{detail}</span>
      </span>
    </button>
  );
}
