// What the find bar's "+ sub-pages" does in the workspace: looks through the
// page and its sub-pages with the core's `find_under`, replaces with
// `replace_under` (one commit, after the open pages are written), opens a
// result with the find bar on the same text, and offers Undo for the commit.

import type { Replaced, VaultClient } from "../../../lib/vault/types";
import { showOpenMenu } from "../../../shell/open-menu";
import type { SubPageFind } from "../../pages/editor/find/sub-pages";
import { linkOpens } from "../open-how";
import { howFromName, useWorkspace } from "../store";
import { writeEverything } from "./before-exit";
import { openAt } from "./jump";
import { flushOpenPage, reloadOpenPage } from "./open-page";
import { canUndo, nextSteps, undoCommitted, undoStep } from "../undo";

const noun = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** Pages open on a changed note show the new text, and the lists catch up. */
async function reloaded(paths: readonly string[]): Promise<void> {
  for (const changed of paths) reloadOpenPage(changed);
  await useWorkspace.getState().refresh();
}

/** Runs a replace in many pages and says what it did, with Undo for its one commit. */
export async function replaceAsOne(run: () => Promise<Replaced>): Promise<Replaced> {
  // Every open page and any waiting edit first, so the replace is a commit of its own.
  await writeEverything();
  const done = await run();
  const changed = done.notes.map(([notePath]) => notePath);
  await reloaded(changed);
  const text = `Replaced ${noun(done.total, "match", "matches")} in ${noun(done.notes.length, "page", "pages")}`;
  useWorkspace.getState().toast(text, undoCommitted(done.commit, { said: "Undid the replace", then: () => reloaded(changed) }));
  return done;
}

/** The latest replace, as a step of the window's undo: also once the page that asked for it was read again. */
let last: number | undefined;

/** `path()` is the page the find bar is on, which the search roots at. */
export function subPageFind(client: VaultClient, path: () => string): SubPageFind {
  return {
    // The page being typed in is written first, so what is found is what is on disk.
    find: async (spec, max) => {
      await flushOpenPage();
      return client.findUnder(path(), spec, max);
    },

    replace: async (request) => {
      last = undefined;
      const before = nextSteps().undo?.id;
      const done = await replaceAsOne(() => client.replaceUnder({ root: path(), ...request }));
      // Without a history there is no step for it, and the last one is of something else.
      const step = nextSteps().undo?.id;
      last = step === before ? undefined : step;
      return done;
    },

    undo: () => {
      if (!canUndo(last)) return false;
      void undoStep(last!);
      return true;
    },

    open: (target, query, how) => openAt(target, { find: [query], bar: true }, how && how !== "here" ? howFromName(how) : linkOpens(path())),

    openMenu: (event, target) => {
      showOpenMenu(event, target);
      return true;
    },

    rename: (target, title) => useWorkspace.getState().rename(target, title),
  };
}
