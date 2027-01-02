// What the bar for picked pages does with them: each is planned here, run by
// use-bulk.ts, and says what it did in its own words.

import type { NoteMeta, PropDef } from "../../../lib/vault/types";
import { counted, sharedProject, trashAll } from "../../library/bulk";
import { addToBoardChanges, insideChanges, removeTagChanges, setPropertyChanges, tagChanges } from "../../tags/views/table/bulk-changes";
import { makeRoom } from "../../workspace/as-project";
import { titleOf } from "../../workspace/names";
import { backToPage } from "../../workspace/placing";
import { placeChanges } from "../../workspace/project-actions";
import { useWorkspace } from "../../workspace/store";
import { MAX_STACK } from "../../workspace/store-layout";
import { goesInside, isWithin, noteAt, treeOf } from "../../workspace/tree";
import { duplicateRows } from "../page-by-page";
import type { Bulk } from "./use-bulk";

const allNotes = () => useWorkspace.getState().notes;
/** " (2 already were; 1 can't move)", or nothing. */
const tail = (...parts: (string | false)[]) => {
  const said = parts.filter(Boolean);
  return said.length > 0 ? ` (${said.join("; ")})` : "";
};

export function actsOn(rows: readonly NoteMeta[], noun: string, { change, each }: Bulk) {
  const paths = rows.map((r) => r.path);
  const what = rows.length === 1 ? `“${titleOf(rows[0]!)}”` : counted(paths, noun);
  return {
    set(def: PropDef, value: unknown, said: string) {
      const planned = setPropertyChanges(rows, def.key, value);
      return change(planned, {
        verb: "Changing",
        reason: value === null ? `Clear ${def.key} on ${what}` : `Set ${def.key} on ${what}`,
        did: (these) => (value === null ? `Cleared ${def.key} on ${these}` : `Set ${def.key} to ${said} on ${these}`),
        undone: `Took back the change to ${def.key}`,
        more: tail(planned.skipped > 0 && `${planned.skipped} already ${planned.skipped === 1 ? "was" : "were"}`),
      });
    },
    tag(tag: string) {
      const planned = tagChanges(rows, tag);
      return change(planned, { verb: "Tagging", reason: `Add #${tag} to ${what}`, did: (these) => `Tagged ${these} #${tag}`, undone: `Took back the tag #${tag}`, more: tail(planned.skipped > 0 && `${planned.skipped} already had it`) });
    },
    untag(tag: string) {
      const planned = removeTagChanges(rows, tag);
      return change(planned, { verb: "Untagging", reason: `Remove #${tag} from ${what}`, did: (these) => `Took #${tag} off ${these}`, undone: `Put the tag #${tag} back`, more: tail(planned.skipped > 0 && `${planned.skipped} didn't have it`) });
    },
    /** Into a project, or with null to the top of Pages, in no other page. */
    move(project: string | null, where: string) {
      const notes = allNotes();
      const { going, changes } = placeChanges(notes, paths, project);
      const stay = rows.filter((n) => !going.some((d) => isWithin(notes, n.path, d.note)));
      const page = project === null ? undefined : treeOf(notes).projectNote.get(project);
      const fixed = stay.filter((n) => !(goesInside(n) || n.kind === "highlight") || (page && isWithin(notes, page.path, n))).length;
      const there = stay.length - fixed;
      return change({ changes, skipped: stay.length }, {
        verb: "Moving",
        reason: `Move ${what} to ${where}`,
        did: (these) => `Moved ${these} to ${where}`,
        undone: "Moved back",
        more: tail(there > 0 && `${there} ${there === 1 ? "was" : "were"} there already`, fixed > 0 && `${fixed} can't go there`),
      });
    },
    /** Inside a page, which is a project from then on and takes what it holds along; not for nothing. */
    async inside(target: NoteMeta) {
      let planned = insideChanges(allNotes(), paths, target);
      const room = planned.changes.length > 0 ? await makeRoom(target.path) : null;
      const moved = new Map(room?.moves);
      const now = (path: string) => moved.get(path) ?? path;
      const into = noteAt(allNotes(), now(target.path));
      if (moved.size > 0 && into) planned = insideChanges(allNotes(), paths.map(now), into);
      return change(planned, { verb: "Moving", reason: `Put ${what} in ${titleOf(target)}`, did: (these) => `Put ${these} in “${titleOf(target)}”`, undone: "Moved back", also: () => backToPage(room), more: tail(planned.skipped > 0 && `${planned.skipped} can't go there`) });
    },
    board(path: string, title: string) {
      return change(
        { changes: addToBoardChanges(path, rows), skipped: 0 },
        {
          verb: "Adding",
          reason: `Add ${what} to ${title}`,
          did: (these) => `Added ${these} to “${title}”`,
          undone: `Took off “${title}”`,
          told: ({ already }) => {
            if (already === 0) return {};
            const added = rows.length - already;
            const were = `${already} ${already === 1 ? "was" : "were"} on it already`;
            return { did: () => (added === 0 ? `Nothing to add: ${were}` : `Added ${added.toLocaleString()} ${noun}${added === 1 ? "" : "s"} to “${title}” (${were})`) };
          },
        },
      );
    },
    async newBoard(title: string) {
      const { client, toast } = useWorkspace.getState();
      if (!client) return false;
      try {
        return await this.board(await client.createBoard(title, sharedProject([...rows])), title);
      } catch (err) {
        toast(err instanceof Error ? err.message : String(err), "failed");
        return false;
      }
    },
    duplicate: () => each("Duplicating", (deps) => duplicateRows(deps, rows)),
    trash: () => each("Moving to the trash", (deps) => trashAll(deps, paths)),
    /** Side by side, the first on top. */
    stack() {
      const { stackAll, toast } = useWorkspace.getState();
      stackAll(paths);
      toast(paths.length > MAX_STACK ? `Opened the first ${MAX_STACK} in the side stack` : `Opened ${paths.length} in the side stack`);
    },
  };
}

export type Acts = ReturnType<typeof actsOn>;
