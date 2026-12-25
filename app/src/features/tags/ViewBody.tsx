// A view of a database by its kind.

import { useEffect } from "react";

import { whenIdle } from "../../lib/idle";
import { lazyNow } from "../../lib/lazy-now";
import type { TagSchema, TagViewKind } from "../../lib/vault/types";
import { CalendarBody } from "./views/CalendarBody";
import { GalleryView } from "./views/GalleryView";
import { KanbanView } from "./views/KanbanView";
import { ListView } from "./views/ListView";
import { TableView } from "./views/TableView";
import type { ViewProps } from "./views/types";

/** The timeline and the chart load when a database has one, once the view in front is drawn. */
const TimelineView = lazyNow(() => import("./views/TimelineView").then((m) => m.TimelineView));
const ChartView = lazyNow(() => import("./views/ChartView").then((m) => m.ChartView));

function useAhead(type: TagViewKind, view: { ready(): boolean; load(): Promise<unknown> }, schema: TagSchema | null): void {
  const wanted = !view.ready() && schema?.views.some((v) => v.type === type) === true;
  useEffect(() => {
    if (!wanted) return;
    // Without a network or a file it is fetched again when it is shown, which says so.
    return whenIdle(() => void view.load().catch(() => {}));
  }, [wanted, view]);
}

export function ViewBody(props: ViewProps) {
  useAhead("timeline", TimelineView, props.schema);
  useAhead("chart", ChartView, props.schema);
  switch (props.view.type) {
    case "kanban":
      return <KanbanView {...props} />;
    case "list":
      return <ListView {...props} />;
    case "gallery":
      return <GalleryView {...props} />;
    case "calendar":
      return <CalendarBody {...props} />;
    case "timeline":
      return <TimelineView {...props} waiting={<p className="kasten-tag-empty">Loading the timeline…</p>} />;
    case "chart":
      return <ChartView {...props} waiting={<div className="kasten-chart-room" aria-busy="true" />} />;
    default:
      return <TableView {...props} />;
  }
}
