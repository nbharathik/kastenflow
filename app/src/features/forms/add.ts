// An entry of a form becomes one page, by the call that "New" in a tag's
// database makes its pages with: one change in the vault, one step for Undo.
// The fields are free for the next entry at once; one the vault refuses comes
// back with the reason.

import { namedByPath } from "../panel/links/related";
import { localStamp } from "../templates/template-vars";
import { titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { untouched } from "../workspace/undo";
import { hand, refused, stateOf, taken } from "./drafts";
import { rest, type Checked } from "./entry";
import type { FormField } from "./spec";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export interface Adding {
  tag: string;
  fields: readonly FormField[];
  /** The project the form is in, which its pages are filed in; null for none. */
  project: string | null;
}

/** Adds what is in the fields of the form `key`, which `checked` read without a problem. Whether the vault took it. */
export async function addEntry(key: string, checked: Checked, { tag, fields, project }: Adding): Promise<boolean> {
  const { client, noteChanged, filesChanged, toast } = useWorkspace.getState();
  if (!client || checked.problems.size > 0) return false;
  const { entry } = stateOf(key);
  const id = hand(key, rest(entry, fields));
  try {
    const made = await client.create({ kind: "page", title: entry.title.trim(), date: localStamp(), tags: [tag], props: checked.props, project, parent: null, ...(entry.body.trim() !== "" ? { body: entry.body } : {}) });
    taken(key, id);
    noteChanged(made.meta);
    // A page related by its path was given an id with it.
    const named = Object.values(checked.props).flatMap(namedByPath);
    if (named.length > 0) void filesChanged(named);
    let bin: string | null = null;
    toast(`Added “${titleOf(made.meta)}”`, {
      label: "Undo",
      // Into the trash and back: words written in it since stay where they are.
      fits: () => untouched(made),
      run: async (say) => (bin = await useWorkspace.getState().trash(made.meta.path, true, say)),
      again: (say) => (bin === null ? false : useWorkspace.getState().restore(bin, say)),
    });
    return true;
  } catch (err) {
    refused(key, id, message(err));
    return false;
  }
}
