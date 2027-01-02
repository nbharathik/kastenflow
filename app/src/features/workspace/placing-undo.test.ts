// Moves in a tree and their Undo: a page goes back to the byte, to its place
// among the others, and several that were dropped together go back together.

import { beforeEach, expect, it, vi } from "vitest";

import { nestNote } from "./placing";
import { MemoryVault } from "./preview/memory-vault";
import { moveInto } from "./project-actions";
import { putBeside } from "./put-beside";
import { useWorkspace } from "./store";
import { derive } from "./store-layout";
import { initialLayout } from "./tabs";
import { forgetSteps, redoLast, undoLast } from "./undo";

const ID = (letter: string) => `01K5Y2WE1C0MEPAGE00000000${letter}`;
const page = (letter: string, title: string, more = "", body = "Text.") => `---\nid: ${ID(letter)}\ntitle: ${title}\n${more}---\n${body}\n`;
const VAULT = {
  "projects/garden/_project.md": "---\ntitle: Garden\ntype: project\n---\n",
  "library/alpha.md": page("A", "Alpha"),
  "library/one.md": page("1", "One", `parent: ${ID("A")}\n`),
  "library/two.md": page("2", "Two", `parent: ${ID("A")}\n`),
  "library/beta.md": page("B", "Beta", "", "See [[Gamma]] and [[One]]."),
  "library/gamma.md": page("C", "Gamma"),
  "Trips/rome.md": page("R", "Rome"),
};

let vault: MemoryVault;
const files = async () => Object.fromEntries(await Promise.all((await vault.list()).map(async ({ path }) => [path, (await vault.read(path)).text])));
const toasts = () => useWorkspace.getState().toasts.map((t) => t.text);

beforeEach(async () => {
  localStorage.clear();
  forgetSteps();
  vault = new MemoryVault(VAULT);
  useWorkspace.setState({ client: null, ready: false, notes: [], ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
});

it("a page put between the sub-pages of another goes back with the order they had, and in again", async () => {
  const before = await files();
  await putBeside("library/gamma.md", "library/one.md", true, "library/alpha.md");
  const after = await files();
  // With a page put inside it, it is a project (as-project.ts), and a page again once that is taken back.
  expect(after["projects/alpha/_project.md"]).toContain("children_order");
  await undoLast();
  expect(await files()).toEqual(before);
  await redoLast();
  expect(await files()).toEqual(after);
});

it("several pages dropped on a project are one thing done, and a sub-page dragged with its page stays in it", async () => {
  const before = await files();
  await moveInto(["library/alpha.md", "library/one.md", "library/gamma.md"], "garden");
  expect(toasts()).toEqual(["Moved 2 pages to Garden"]);
  const after = await files();
  expect(after["projects/garden/pages/one.md"]).toBe(VAULT["library/one.md"]);
  await undoLast();
  expect(await files()).toEqual(before);
});

it("takes a move back by its commit, and places the page again only where that no longer fits", async () => {
  const client = useWorkspace.getState().client!;
  const nest = client.nest.bind(client);
  vi.spyOn(client, "nest").mockImplementation(async (path, parent) => ({ ...(await nest(path, parent)), commit: "c1" }));
  const undone = vi.spyOn(client, "undoCommit").mockResolvedValue({ reverted: ["c1"], conflict: null });
  await nestNote("library/gamma.md", "library/beta.md");
  await undoLast();
  expect(undone).toHaveBeenCalledWith("c1");
  // Nothing else was asked of the vault: the commit is all of it.
  expect(client.nest).toHaveBeenCalledTimes(1);

  undone.mockResolvedValue({ reverted: [], conflict: { commit: "c1", summary: "", path: "library/gamma.md", detail: "Changed" } });
  await nestNote("library/gamma.md", "library/alpha.md");
  await undoLast();
  expect((await files())["library/gamma.md"]).toContain(`parent: ${ID("B")}`);
});

it("takes a rename back by its commit, and names the page back only where that no longer fits", async () => {
  const client = useWorkspace.getState().client!;
  const rename = client.rename.bind(client);
  const renamed = vi.spyOn(client, "rename").mockImplementation(async (path, title) => ({ ...(await rename(path, title)), commit: "c1" }));
  const undone = vi.spyOn(client, "undoCommit").mockResolvedValue({ reverted: ["c1"], conflict: null });
  await useWorkspace.getState().rename("library/gamma.md", "Delta");
  await undoLast();
  expect(undone).toHaveBeenCalledWith("c1");
  expect(renamed).toHaveBeenCalledTimes(1);
  expect(useWorkspace.getState().toasts.at(-1)).toMatchObject({ text: "Renamed “Delta” to “Gamma”", action: { label: "Redo" } });

  undone.mockResolvedValue({ reverted: [], conflict: { commit: "c1", summary: "", path: "library/two.md", detail: "Changed" } });
  await useWorkspace.getState().rename("library/two.md", "Second");
  await undoLast();
  expect((await files())["library/two.md"]).toContain("title: Two");
});

it("says so when a page cannot go back to a folder of the person's own", async () => {
  await useWorkspace.getState().move("Trips/rome.md", "garden");
  await undoLast();
  expect(toasts().at(-1)).toContain("in library, not in Trips");
});
