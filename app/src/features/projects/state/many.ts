// Changing the state of one or several projects at once: each through the
// core's own project change, with one notice and one Undo for all of them.

import type { ProjectStateChange } from "../../../lib/vault/project-types";
import type { NoteMeta } from "../../../lib/vault/types";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { still } from "../../workspace/undo";
import { undoMany } from "../../workspace/undo-many";
import { previousState } from "./state-actions";

/** What may be changed for many at once. */
export type ManyChange = Pick<ProjectStateChange, "status" | "health" | "reviewAfter">;

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const state = (note: NoteMeta) => [note.props.status, note.props.health, note.props.review_after];

/** The change that puts back what `change` replaces on the page; null when it says something the app cannot write back. */
function wayBack(note: NoteMeta, change: ManyChange): ManyChange | null {
  const { reviewAfter, ...rest } = change;
  const back = previousState(note.props, rest);
  if (!back) return null;
  const was = note.props.review_after;
  return reviewAfter === undefined ? back : { ...back, reviewAfter: typeof was === "string" && was.trim() ? was.trim() : null };
}

/** Changes each of `pages`; `said` words it for "“Trip”" or "3 projects". True when any was changed. */
export async function changeProjects(pages: readonly NoteMeta[], change: ManyChange, said: (what: string, many: boolean) => string): Promise<boolean> {
  const { client, noteChanged, toast } = useWorkspace.getState();
  if (!client) return false;
  const done: { saved: NoteMeta; back: ManyChange | null }[] = [];
  let failed = 0;
  let why = "";
  for (const page of pages) {
    try {
      const { meta } = await client.setProjectState(page.path, change);
      noteChanged(meta);
      done.push({ saved: meta, back: wayBack(page, change) });
    } catch (err) {
      failed++;
      why ||= message(err);
    }
  }
  if (done.length === 0) {
    if (failed > 0) toast(why, "failed");
    return false;
  }
  const many = done.length > 1;
  const text = said(many ? `${done.length} projects` : `“${titleOf(done[0]!.saved)}”`, many) + (failed > 0 ? ` (${failed} failed: ${why})` : "");
  const undoable = done.flatMap(({ saved, back }) => (back ? [{ saved, back }] : []));
  toast(
    text,
    undoable.length === 0
      ? undefined
      : {
          label: "Undo",
          run: undoMany(undoable, {
            name: ({ saved }) => titleOf(saved),
            back: async ({ saved, back }) => {
              if (!still(saved, state)) return false;
              useWorkspace.getState().noteChanged((await client.setProjectState(saved.path, back)).meta);
              return true;
            },
            did: "put back",
            gone: "had changed since",
          }),
        },
  );
  return true;
}
