// The saved views of a tag that this version cannot draw: another tool's, or
// of a kind a newer version has. They stay in the tag's file, each in its
// place, whatever is saved over them. The core does the same
// (`engine/tag_lists.rs`), and so does the browser preview.

import type { TagViewKind } from "./types";

export const VIEW_KINDS: readonly TagViewKind[] = ["table", "kanban", "list", "gallery", "calendar", "timeline", "chart"];

/** Whether a view can be shown: it has a name and a kind known here. */
export function isShown(raw: unknown): raw is Record<string, unknown> & { type: TagViewKind } {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return false;
  const { name, type } = raw as Record<string, unknown>;
  return typeof name === "string" && name.trim() !== "" && VIEW_KINDS.includes(type as TagViewKind);
}

/** `next`, the views that can be shown, with those of `stored` that cannot, each where it was in the list. */
export function withUnshown<V>(next: readonly V[], stored: readonly V[]): V[] {
  const out = next.filter(isShown) as V[];
  stored.forEach((view, at) => {
    if (!isShown(view)) out.splice(at, 0, view);
  });
  return out;
}
