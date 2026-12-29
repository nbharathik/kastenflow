import { type JSX, useSyncExternalStore } from "react";

import { useAiStatus } from "../panels/ai/useAiStatus.ts";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { TextButton } from "../ui/Button.tsx";
import { designWatch, reviewWords } from "./watch.ts";

/** The line above the assistant once it has changed the design: how much, and the way to look at it. Nothing opens by itself over the work. */
export function ReviewLine({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element | null {
  const watch = designWatch(session);
  const review = useSyncExternalStore(watch.subscribe, watch.getSnapshot);
  const status = useAiStatus(session.host);
  if (status === "working" || !watch.waiting) return null;
  return (
    <div className="ks-dock-review" role="status">
      <span>{reviewWords(review)}.</span>
      <TextButton onClick={() => ui.openDialog("design-review")}>Review</TextButton>
    </div>
  );
}
