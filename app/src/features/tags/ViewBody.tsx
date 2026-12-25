// A view of a database by its kind.

import { Suspense, useEffect } from "react";

import { whenIdle } from "../../lib/idle";
import { lazyNow } from "../../lib/lazy-now";
import type { TagSchema } from "../../lib/vault/types";
import { CalendarBody } from "./views/CalendarBody";
import { GalleryView } from "./views/GalleryView";
import { KanbanView } from "./views/KanbanView";
import { ListView } from "./views/ListView";
import { TableView } from "./views/TableView";
import type { ViewProps } from "./views/types";

/** The timeline loads when a database has one, once the view in front is drawn. */
const TimelineView = lazyNow(() => import("./views/TimelineView").then((m) => m.TimelineView));

function useTimelineAhead(schema: TagSchema | null): void {
  const wanted = !TimelineView.ready() && schema?.views.some((view) => view.type === "timeline") === true;
  useEffect(() => {
    if (!wanted) return;
    // Without a network or a file it is fetched again when it is shown, which says so.
    return whenIdle(() => void TimelineView.load().catch(() => {}));
  }, [wanted]);
}

export function ViewBody(props: ViewProps) {
  useTimelineAhead(props.schema);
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
