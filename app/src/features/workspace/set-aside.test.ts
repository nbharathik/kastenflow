// What goes to the trash leaves Favourites and the pins, and has its places
// back when it does.

import { beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "./preview/memory-vault";
import { usePrefs } from "./prefs";
import { restoreFrom } from "./restore-from";
import { useWorkspace } from "./store";

const PAGE = "projects/trip/_project.md";
const PLAN = "projects/trip/pages/plan.md";
const BOARD = "projects/trip/boards/map.canvas";
const OTHER = "library/other.md";
const SEED = {
  [PAGE]: "---\nid: 01TRIP\ntitle: Trip\ntype: project\n---\n",
  [PLAN]: "---\nid: 01PLAN\ntitle: Plan\ntype: page\n---\n",
  [BOARD]: '{"nodes":[],"edges":[]}',
  [OTHER]: "---\nid: 01OTHER\ntitle: Other\ntype: page\n---\n",
};

let vault: MemoryVault;
const state = () => useWorkspace.getState();
const lists = () => {
  const { favourites, pinnedPages, pinnedProjects } = usePrefs.getState();
  return { favourites, pinnedPages, pinnedProjects };
};
const MARKED = { favourites: [PLAN, OTHER, BOARD, PAGE], pinnedPages: [PLAN], pinnedProjects: ["home", "trip"] };

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault(SEED);
  useWorkspace.setState({ toasts: [] });
  await state().connect({ client: vault });
  usePrefs.getState().set(MARKED);
});

describe("favourites and pins of what goes to the trash", () => {
  it("go with a project, and Undo puts each where it was", async () => {
    await state().trash(PAGE);
    expect(lists()).toEqual({ favourites: [OTHER], pinnedPages: [], pinnedProjects: ["home"] });
    await state().toasts.at(-1)!.action!.run();
    expect(lists()).toEqual(MARKED);
  });

  it("come back in a later session too, however it is restored", async () => {
    const trashed = (await state().trash(PAGE, true))!;
    expect(JSON.parse(localStorage.getItem("kasten.window:Browser preview")!).setAside).toHaveLength(1);
    await restoreFrom(vault, trashed);
    expect(lists()).toEqual(MARKED);
    // Kept only as long as they are of use.
    expect(JSON.parse(localStorage.getItem("kasten.window:Browser preview")!).setAside).toEqual([]);
  });

  it("follow a project that comes back in another folder", async () => {
    const trashed = (await state().trash(PAGE, true))!;
    // Another project is given its name meanwhile.
    expect((await vault.create({ kind: "project", title: "Trip", date: "2026-01-02" })).meta.path).toBe(PAGE);
    await state().restore(trashed);
    const now = (path: string) => path.replace("projects/trip/", "projects/trip-2/");
    expect(lists()).toEqual({ favourites: [now(PLAN), OTHER, now(BOARD), now(PAGE)], pinnedPages: [now(PLAN)], pinnedProjects: ["home", "trip-2"] });
  });

  it("come back for one page or board, and once", async () => {
    const trashed = (await state().trash(PLAN, true))!;
    expect(lists().favourites).toEqual([OTHER, BOARD, PAGE]);
    usePrefs.getState().toggleFavourite(PLAN);
    await state().restore(trashed);
    expect(lists().favourites).toEqual([OTHER, BOARD, PAGE, PLAN]);
    const board = (await state().trash(BOARD, true))!;
    await state().restore(board);
    expect(lists().favourites).toEqual([OTHER, BOARD, PAGE, PLAN]);
  });
});
