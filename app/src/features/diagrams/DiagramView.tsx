import { useEffect, useState } from "react";

import { DIAGRAMS_VIEW } from "../../plugins/diagrams/manifest";
import { usePaneId } from "../workspace/pane-context";
import { useWorkspace } from "../workspace/store";
import { DiagramEditor } from "./DiagramEditor";

/**
 * A diagram in a tab: the editor fills the pane. After a conflict the editor goes on with a copy, and the tab follows it. Only the tab in use
 * can be taken somewhere, so one that is hidden, or in the other pane, follows when it is next used; its editor shows the copy all the same.
 */
export function DiagramView({ path }: { path: string }) {
  const pane = usePaneId();
  const inUse = useWorkspace((s) => s.layout.focus === pane);
  const [copy, setCopy] = useState<string | null>(null);
  useEffect(() => {
    if (!copy || !inUse) return;
    setCopy(null);
    useWorkspace.getState().go({ view: DIAGRAMS_VIEW, path: copy }, "here");
  }, [copy, inUse]);
  return <DiagramEditor path={path} onMoved={setCopy} />;
}
