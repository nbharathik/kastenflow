// A view of a database by its kind.

import { Suspense, lazy } from "react";

import { CalendarBody } from "./views/CalendarBody";
import { GalleryView } from "./views/GalleryView";
import { KanbanView } from "./views/KanbanView";
import { ListView } from "./views/ListView";
import { TableView } from "./views/TableView";
import type { ViewProps } from "./views/types";

/** The timeline loads when a database first shows one. */
const TimelineView = lazy(() => import("./views/TimelineView").then((m) => ({ default: m.TimelineView })));

export function ViewBody(props: ViewProps) {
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
      return (
        <Suspense fallback={<p className="kasten-tag-empty">Loading the timeline…</p>}>
          <TimelineView {...props} />
        </Suspense>
      );
    default:
      return <TableView {...props} />;
  }
}
