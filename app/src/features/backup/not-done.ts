// What is said when something asked of the backup was not done, or not all of
// it, with the way on. A repository that became public is the person's to decide
// on, in the backup's panel; anything else can be tried again.

import { notSavedWords, type NotSaved } from "../workspace/page/not-saved";
import { useWorkspace } from "../workspace/store";
import { message } from "./parts";
import { showBackup } from "./popover-state";

const isPublic = (err: unknown): boolean => typeof err === "object" && err !== null && (err as { kind?: unknown }).kind === "publicRepo";

export function tellNotDone(err: unknown, again: () => unknown): void {
  useWorkspace.getState().toast(message(err), { failed: true, ...(isPublic(err) ? { action: { label: "Choose", run: showBackup } } : { again }) });
}

/** Says that a backup went well, and stays when some pages' last words could not be saved and so did not go with it. */
export function tellDone(said: string, left: readonly NotSaved[]): void {
  const { toast } = useWorkspace.getState();
  if (left.length === 0) toast(said, undefined);
  else toast(`${said} ${notSavedWords(left)}, so ${left.length === 1 ? "its" : "their"} last changes are not in the backup yet`, "failed");
}
