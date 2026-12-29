// A board needs a choice to make its columns from. For picked pages that have
// none, one step gives them a Status: it is written into the pages (`Todo`,
// where a page has no status yet), and the view keeps the choices. One Undo
// takes both back.

import type { BatchChange } from "../../lib/vault/batch-types";
import type { NoteMeta, TagSchema } from "../../lib/vault/types";
import { counted } from "../library/bulk";
import { runAll, undoAll } from "../pick/run-all";
import { useWorkspace } from "../workspace/store";
import type { PagesForm } from "./form";
import { ownAfter, readProperties, statusFor, STATUS_OPTIONS } from "./schema";
import type { Settings } from "./settings";

const blank = (value: unknown) => value === null || value === undefined || (typeof value === "string" && value.trim() === "") || (Array.isArray(value) && value.length === 0);

/** The changes that give each page without a status one. */
export function statusChanges(notes: readonly NoteMeta[], key: string): BatchChange[] {
  return notes.filter((note) => blank(note.props[key])).map((note) => ({ kind: "update_props", path: note.path, props: { [key]: STATUS_OPTIONS[0] } }));
}

/** Gives `notes` a Status. `set` writes settings of the view, and says when it was refused. */
export async function addStatus({ notes, schema, form, set }: { notes: readonly NoteMeta[]; schema: TagSchema; form: PagesForm; set(change: Settings): boolean }): Promise<void> {
  const { toast } = useWorkspace.getState();
  const status = statusFor(schema.properties);
  const own = readProperties(form.settings.properties);
  const properties = ownAfter([], own, [...own.filter((def) => def.key !== status.key), status]);
  const before = { properties: form.settings.properties, group_by: form.settings.group_by };
  // The view first: where it cannot be changed, no page is written to.
  if (!set({ properties, group_by: status.key })) return;
  const changes = statusChanges(notes, status.key);
  if (changes.length === 0) return;
  const what = counted(changes.map((change) => String(change.path)), "page");
  const ran = await runAll(changes, { reason: `Add a Status to ${what}` });
  if (ran.made.length === 0) {
    set(before);
    toast(ran.why ?? "Nothing was changed.", "failed");
    return;
  }
  const back = undoAll(ran, `Took the Status out of ${what} again`);
  const said = ran.why === null ? `Added a Status to ${what}` : `Added a Status to ${ran.made.length} of ${changes.length} pages: ${ran.why}`;
  toast(said, back && { label: "Undo", run: async (say) => (await back(say)) !== false && set(before) });
}
