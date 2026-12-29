// Keeping what was typed: where it lands, and that Ctrl+Z takes back only it.

import { beforeEach, describe, expect, it } from "vitest";

import { withoutLines } from "../dashboard/todo-actions";
import { keepThought } from "./keep-thought";
import { MemoryVault } from "./preview/memory-vault";
import { useWorkspace } from "./store";
import { redoLast, undoLast } from "./undo";

const PAGE = "projects/trip/_project.md";
const HEAD = "---\ntitle: Trip\ntype: project\nodd:  kept   as it is\n---\n";
let vault: MemoryVault;
/** The page without the stamp a write leaves in its frontmatter. */
const text = async (path: string) => (await vault.read(path)).text.replace(/^updated: .*\n/m, "");

beforeEach(async () => {
  vault = new MemoryVault({ [PAGE]: `${HEAD}About it.\n` });
  await useWorkspace.getState().connect({ client: vault });
});

describe("keeping a thought", () => {
  it("makes a note in the Inbox, and Ctrl+Z puts it in the trash", async () => {
    const kept = await keepThought("A lamp made of ice #idea");
    expect(kept).toMatchObject({ title: "A lamp made of ice", place: "Inbox" });
    expect((await vault.read(kept!.path)).meta.tags).toEqual(["idea"]);
    await undoLast();
    expect((await vault.list()).some((n) => n.path === kept!.path)).toBe(false);
    expect(await vault.listTrash()).toHaveLength(1);
    await redoLast();
    expect((await vault.list()).some((n) => n.path === kept!.path)).toBe(true);
  });

  it("puts a to-do on the page of its project, and takes back just that", async () => {
    await keepThought("Book the train @2026-12-26 9:00 >trip", { todo: true });
    expect(await text(PAGE)).toBe(`${HEAD}About it.\n\n## To-dos\n\n- [ ] Book the train @2026-12-26 09:00\n`);
    await undoLast();
    expect(await text(PAGE)).toBe(`${HEAD}About it.\n`);
  });

  it("leaves what was written meanwhile when a to-do is taken back", async () => {
    await keepThought("[] Pack >trip");
    const now = await vault.read(PAGE);
    await vault.saveBody(PAGE, `${(await text(PAGE)).slice(HEAD.length)}Words of somebody else.\n`, now.hash);
    await undoLast();
    expect(await text(PAGE)).toBe(`${HEAD}About it.\n\n## To-dos\n\nWords of somebody else.\n`);
  });

  it("says so and gives nothing back when it is refused", async () => {
    vault.capture = () => Promise.reject(new Error("The vault is read-only"));
    expect(await keepThought("Keep me")).toBeNull();
    expect(useWorkspace.getState().toasts.at(-1)).toMatchObject({ text: "The vault is read-only", failed: true });
  });

  it("takes no line away when it cannot tell which one", () => {
    expect(withoutLines("- [ ] a\n- [ ] b\n- [ ] a\n", "- [ ] a")).toBeNull();
    expect(withoutLines("- [ ] a\r\n- [ ] b\r\n", "- [ ] a")).toBe("- [ ] b\r\n");
  });
});
