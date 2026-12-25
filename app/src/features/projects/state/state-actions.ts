// Changing a project's status or health from wherever the app offers it: the
// hub's cards, the project's own page and its overview. The core makes the
// change in one commit; this takes the new page into the note list and says
// what happened, with an Undo that puts the old values back.

import { dayFrom, nearDay } from "../../../lib/dates";
import type { ProjectStateChange } from "../../../lib/vault/project-types";
import type { NoteMeta } from "../../../lib/vault/types";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { healthOfProps, statusOfProps } from "./status";
import { still, type Say } from "../../workspace/undo";

/** What a change here may touch: the status (with the day and the reason of a pause) and the health. */
export type StateChange = Pick<ProjectStateChange, "status" | "health" | "pausedUntil" | "pausedFor">;

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const words = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const named = (value: unknown) => typeof value === "string" && value.trim() !== "";

/** The change that puts back what `change` replaces, from the page's properties
 * as they are now; null when the page says something the app cannot write
 * back (a status of its own making). */
export function previousState(props: Readonly<Record<string, unknown>>, change: StateChange): StateChange | null {
  const back: StateChange = {};
  if ("status" in change) {
    const was = statusOfProps(props);
    if (!named(props.status)) back.status = null;
    else if (was !== "Other") back.status = was;
    else return null;
  }
  // Another status takes a pause's day and reason away: they go back with it.
  if (statusOfProps(props) === "Paused") {
    if ("status" in change || "pausedUntil" in change) back.pausedUntil = words(props.paused_until);
    if ("status" in change || "pausedFor" in change) back.pausedFor = words(props.paused_for);
  }
  if ("health" in change) {
    const was = healthOfProps(props);
    if (was === null) back.health = null;
    else if (was !== "Other") back.health = was;
    else return null;
  }
  return back;
}

/** What a change is called in a notice. */
function said(title: string, change: StateChange): string {
  if (change.status === null) return `“${title}” is Active again`;
  if (change.status === "Paused" && change.pausedUntil) return `“${title}” is paused until ${nearDay(change.pausedUntil, dayFrom()).replace(/^(Today|Tomorrow)$/, (word) => word.toLowerCase())}`;
  if (change.status) return `“${title}” is now ${change.status}`;
  return change.health ? `“${title}” is ${change.health}` : `Cleared the health of “${title}”`;
}

/**
 * Sets the status and health of the project whose page is `note`. Toasts what
 * it did, with an Undo (none when the old value cannot be written back), or the core's reason for refusing. False when it did not
 * change.
 */
export async function changeProjectState(note: Pick<NoteMeta, "path" | "title" | "props" | "kind">, change: StateChange, say: Say = useWorkspace.getState().toast): Promise<boolean> {
  const { client, noteChanged } = useWorkspace.getState();
  if (!client) return false;
  const back = previousState(note.props, change);
  let saved;
  try {
    saved = await client.setProjectState(note.path, change);
  } catch (err) {
    say(message(err), "failed");
    return false;
  }
  noteChanged(saved.meta);
  const title = titleOf(note);
  say(said(title, change), back ? {
    label: "Undo",
    run: (say) => changeProjectState(saved.meta, back, say),
    fits: () => still(saved.meta, (n) => [n.props.status, n.props.health, n.props.paused_until, n.props.paused_for]),
  } : undefined);
  return true;
}
