// A quick note from anywhere: Home's "Quick note", the palette's command and
// the key. Its own small file, so the first window can offer it without
// loading every command the palette lists (overlays/commands.ts).

import { firstVisible } from "../../shell/visible-dom";
import { useWorkspace } from "./store";

/** A quick note: into the capture box when one is on screen (the focused
 * pane's first), else a new card as a draft, which makes no file until
 * written in. */
export function captureCard(): void {
  const box = firstVisible<HTMLTextAreaElement>(".kasten-pane.is-focused [data-capture-box]") ?? firstVisible<HTMLTextAreaElement>("[data-capture-box]");
  if (box && !box.disabled) return box.focus();
  const { place, notes, newPage } = useWorkspace.getState();
  const here = place.view === "page" ? notes.find((n) => n.path === place.path) : undefined;
  newPage({ kind: "card", project: here?.project ?? null });
}
