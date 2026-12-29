// Setting one value from a view (a cell, a card moved to another column) so
// that it can be taken back: one that was emptied says so with an Undo, for
// that is how a slip of Delete looks, and any other change is the last step
// for Ctrl+Z.

import { dayOf } from "../../lib/dates";
import type { NoteMeta, PropDef } from "../../lib/vault/types";
import { schemaOf } from "../panel/properties/schemas";
import { titleOf } from "../workspace/names";
import { flushPath, reloadOpenPage } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { remember, undoCommitted, undoValues } from "../workspace/undo";
import { setValue, waiting } from "./actions";
import { useTags } from "./store";
import { isEmpty, lower, numberOf } from "./values";

/** Whether a value could not be set again by hand: an option that is gone, a word where a number belongs. */
export function strays(def: PropDef, value: unknown): boolean {
  if (isEmpty(value)) return false;
  const known = (item: unknown) => def.options.some((o) => lower(o) === lower(String(item)));
  switch (def.type) {
    case "select":
      return Array.isArray(value) || (def.options.length > 0 && !known(value));
    case "multi_select":
      return def.options.length > 0 && !(Array.isArray(value) ? value : [value]).every(known);
    case "number":
      return numberOf(value) === null;
    case "date":
      return typeof value !== "string" || dayOf(value) === null;
    case "checkbox":
      return typeof value !== "boolean";
    case "url":
      return typeof value !== "string" || !/:\/\/|^mailto:/.test(value);
    default:
      return false;
  }
}

const defsOf = (note: NoteMeta, key: string): PropDef[] => {
  const { schemas } = useTags.getState();
  return note.tags.flatMap((tag) => schemaOf(schemas, tag)?.properties.filter((p) => p.key === key) ?? []);
};

/** A value in a notice's words. */
export const wordsOf = (value: unknown): string => (Array.isArray(value) ? value.join(", ") : String(value));

/** Sets the value as one commit that can go back whole, for a value that cannot be set again. Null when there is no
 * history to take it back from (also in the browser preview). */
export async function setInOneCommit(path: string, key: string, value: unknown): Promise<string | null> {
  const { client, filesChanged } = useWorkspace.getState();
  try {
    await flushPath(path);
    const run = await client?.runBatch([{ kind: "update_props", path, props: { [key]: value } }], "Set a value");
    await filesChanged([path]);
    reloadOpenPage(path);
    return run?.commit ?? null;
  } catch {
    return null;
  }
}

/** Sets `key` of `note`; false when the core refused, which is told. With `said`, a notice says so with its Undo, as for a page dragged to another place. */
export async function saveValue(note: NoteMeta, key: string, value: unknown, said?: string): Promise<boolean> {
  const before = note.props[key] ?? null;
  const title = titleOf(note);
  const { toast } = useWorkspace.getState();
  const cleared = `Cleared ${key} of “${title}”`;
  const changed = said ?? `Changed ${key} of “${title}”`;
  const loud = said !== undefined;
  const stray = defsOf(note, key).some((def) => strays(def, before));
  const commit = stray ? await setInOneCommit(note.path, key, value) : null;
  if (commit) {
    const undo = undoCommitted(commit)!;
    if (loud || isEmpty(value)) toast(said ?? cleared, undo);
    else remember(changed, undo);
    return true;
  }
  const saved = await setValue(note.path, key, value);
  if (!saved) return false;
  const now = saved.meta.props[key] ?? null;
  if (JSON.stringify(now) === JSON.stringify(before)) return true;
  // Without history nothing can write it again, so the notice says what it was.
  if (stray) {
    toast(`${isEmpty(now) ? (said ?? cleared) : changed}. It was “${wordsOf(before)}”`);
    return true;
  }
  const undo = undoValues(saved.meta, { [key]: before }, async (values, say) => (await setValue(note.path, key, values[key], say)) !== null);
  if (loud || isEmpty(now)) toast(said ?? cleared, undo);
  else remember(changed, undo);
  return true;
}

/** Sets one cell of a table, on top of what still waits to be written for its page. False when it was refused. */
export async function setCell(path: string, key: string, value: unknown, said?: string): Promise<boolean> {
  await waiting(path);
  const note = noteAt(useWorkspace.getState().notes, path);
  return note ? saveValue(note, key, value, said) : (await setValue(path, key, value)) !== null;
}
