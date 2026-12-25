// A quick note from anywhere: Home's "Quick note", the palette's command and
// the key. Its own small file, so the first window can offer it without
// loading every command the palette lists (overlays/commands.ts).

import { useShell } from "../../lib/store";
import { useWorkspace } from "./store";

/** Opens the box for a quick note over where you are. */
export function captureCard(): void {
  const { client, choosing } = useWorkspace.getState();
  if (client && !choosing) useShell.getState().setQuickNote(true);
}
