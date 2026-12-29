// What an undo from History brings out of the trash has its places in
// Favourites and among the pins again.

import { beforeEach, expect, it } from "vitest";

import { MemoryVault } from "./preview/memory-vault";
import { usePrefs } from "./prefs";
import { useWorkspace } from "./store";

const PAGE = "projects/trip/_project.md";
const PLAN = "projects/trip/pages/plan.md";
const OTHER = "library/other.md";
const MARKED = { favourites: [PLAN, OTHER, PAGE], pinnedPages: [PLAN], pinnedProjects: ["home", "trip"] };

/** A vault whose undo does what `undo` says. */
class WithUndo extends MemoryVault {
  undo: () => Promise<unknown> = async () => {};
  override async undoCommit(commit: string) {
    await this.undo();
    return { reverted: [commit], conflict: null };
  }
}

let vault: WithUndo;
const lists = () => {
  const { favourites, pinnedPages, pinnedProjects } = usePrefs.getState();
  return { favourites, pinnedPages, pinnedProjects };
};

beforeEach(async () => {
  localStorage.clear();
  vault = new WithUndo({
    [PAGE]: "---\nid: 01TRIP\ntitle: Trip\ntype: project\n---\n",
    [PLAN]: "---\nid: 01PLAN\ntitle: Plan\ntype: page\n---\n",
    [OTHER]: "---\nid: 01OTHER\ntitle: Other\ntype: page\n---\n",
  });
  await useWorkspace.getState().connect({ client: vault });
  usePrefs.getState().set(MARKED);
});

it("puts a project's marks back when its trashing is undone", async () => {
  const trashed = (await useWorkspace.getState().trash(PAGE, true))!;
  expect(lists().favourites).toEqual([OTHER]);
  vault.undo = () => vault.restore(trashed);
  await useWorkspace.getState().client!.undoCommit("c0ffee");
  expect(lists()).toEqual(MARKED);
});

it("leaves them alone for what only left the trash, and keeps them for later", async () => {
  await useWorkspace.getState().trash(PAGE, true);
  const { trash } = vault["data"];
  vault.undo = async () => void (vault["data"].trash = {});
  await useWorkspace.getState().client!.undoCommit("c0ffee");
  expect(lists().favourites).toEqual([OTHER]);
  // Emptied, then undone: Restore still knows them.
  vault["data"].trash = trash;
  await useWorkspace.getState().restore((await vault.listTrash())[0]!.trashed);
  expect(lists()).toEqual(MARKED);
});
