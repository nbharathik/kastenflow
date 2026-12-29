// Adding the property a project's view lacks, in one change with one Undo: a
// task's goes into the `task` tag (its schema, through the core), a page's into
// the project page's `overview`, where the project's views keep theirs.

import type { NoteMeta, PropDef } from "../../../lib/vault/types";
import { writeProps } from "../../calendar/write";
import { schemaOf } from "../../panel/properties/schemas";
import { useTags } from "../../tags/store";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import type { Say } from "../../workspace/undo";
import { addProperties, overviewProp, readOverview } from "../overview/overview";
import { joined, TASK_TAG } from "./shows";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const names = (defs: readonly PropDef[]) => defs.map((d) => `“${d.key}”`).join(" and ");

/** Gives the project's tasks or pages these properties; those of the same name stay as they are. False when it was refused. */
export async function addMissing(project: NoteMeta, of: "tasks" | "pages", defs: readonly PropDef[]): Promise<boolean> {
  const { toast } = useWorkspace.getState();
  if (of === "tasks") {
    const before = schemaOf(useTags.getState().schemas, TASK_TAG)?.properties ?? [];
    const next = joined(before, defs);
    if (!(await useTags.getState().saveProperties(TASK_TAG, next))) return false;
    toast(`Tasks have ${names(defs)} now`, {
      label: "Undo",
      run: () => useTags.getState().saveProperties(TASK_TAG, [...before]),
      fits: () => JSON.stringify(schemaOf(useTags.getState().schemas, TASK_TAG)?.properties.map((p) => p.key)) === JSON.stringify(next.map((p) => p.key)),
    });
    return true;
  }
  const write = async (change: (was: ReturnType<typeof readOverview>) => ReturnType<typeof readOverview>, say: Say = toast): Promise<boolean> => {
    const { client, notes, noteChanged } = useWorkspace.getState();
    const page = noteAt(notes, project.path);
    if (!client || !page) return false;
    try {
      const saved = await writeProps(client, page.path, { overview: overviewProp(change(readOverview(page.props))) });
      noteChanged(saved.meta);
      return true;
    } catch (err) {
      say(message(err), "failed");
      return false;
    }
  };
  if (!(await write((was) => addProperties(was, defs)))) return false;
  const added = new Set(defs.map((d) => d.key));
  toast(`This project's pages have ${names(defs)} now`, {
    label: "Undo",
    // Only what was added goes: the views changed since stay.
    run: (say) => write((was) => ({ ...was, properties: was.properties?.filter((p) => !added.has(p.key)) }), say),
  });
  return true;
}
