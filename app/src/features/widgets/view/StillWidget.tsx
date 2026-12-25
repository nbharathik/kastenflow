// A widget to look at: in a page shown inside another, in a version of long
// ago. Nothing in it can be changed.

import { useMemo } from "react";

import type { WidgetHost } from "./host";
import { WidgetView } from "./WidgetView";

export function StillWidget({ source, pagePath = null, pageBody = "" }: { source: string; pagePath?: string | null; pageBody?: string }) {
  const host = useMemo<WidgetHost>(
    () => ({ place: "page", editable: false, pagePath, pageBody: () => pageBody, change: () => {}, source: () => source, replace: () => {} }),
    [source, pagePath, pageBody],
  );
  return <WidgetView source={source} host={host} />;
}
