// Putting picked pages in a view: in the open page as a step of its own undo,
// at the end of a page that is not open as one change with one Undo. The
// picked pages are never written to, and a locked page refuses.

import { undo } from "@milkdown/kit/prose/history";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { VaultClient } from "../../lib/vault/types";
import { makeEditor, type Harness } from "../pages/editor/columns/harness";
import { insertPagesView } from "../pages/editor/pages-view/ops";
import { openNote } from "../pages/editor/session";
import { registerPage, setPageInsert } from "../workspace/page/open-page";
import { PageSession, type SessionEvents } from "../workspace/page/page-session";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { appendView, insertView, linksTo } from "./place";

const PAGE = "library/plan.md";
const front = (id: string, title: string, more = "") => `---\nid: ${id}\ntitle: ${title}\ntype: page\n${more}---\n`;
const FILES = {
  [PAGE]: `${front("PLAN", "Plan")}Words  \n\n* an *odd*  list\n`,
  "library/one.md": `${front("ONE", "One")}First\n`,
  "library/two.md": `${front("TWO", "Two")}Second\n`,
  "library/other/two.md": `${front("TWOB", "Two")}Another\n`,
  "library/locked.md": `${front("LOCKED", "Locked", "locked: true\n")}Shut\n`,
};
const VIEW = "<!-- view table -->\n\n- [[One]]\n\n<!-- /view -->";
const text = async (path: string) => (await vault.read(path)).text;

let h: Harness;
let vault: MemoryVault;
beforeAll(async () => {
  h = await makeEditor();
});
afterAll(async () => {
  await h.destroy();
});
beforeEach(async () => {
  vault = new MemoryVault({ ...FILES });
  await useWorkspace.getState().connect({ client: vault });
  useWorkspace.setState({ toasts: [] });
});
const client = () => useWorkspace.getState().client!;

describe("a page that is not open", () => {
  it("gets the view at its end, and Undo gives it back byte for byte", async () => {
    const back = await appendView(client(), PAGE, { kind: "table", links: ["One"] });
    expect(await text(PAGE)).toContain(`list\n\n${VIEW}\n`);
    expect(await text("library/one.md")).toBe(FILES["library/one.md"]);
    await back.run(() => {});
    expect((await text(PAGE)).endsWith(FILES[PAGE]!.split("---\n")[2]!)).toBe(true);
    expect(await text(PAGE)).not.toContain("view");
  });

  it("is one commit where the vault makes them, taken back as one", async () => {
    const runBatch = vi.fn(async () => ({ changes: 1, results: [{}], commit: "c0ffee" }));
    const undoCommit = vi.fn(async () => ({ commit: "beef", conflict: null }));
    const stub = Object.assign(Object.create(vault) as VaultClient, { runBatch, undoCommit });
    useWorkspace.setState({ client: stub });
    const back = await appendView(stub, PAGE, { kind: "table", links: ["One"] });
    expect(runBatch).toHaveBeenCalledWith([{ kind: "append", path: PAGE, markdown: VIEW }], "Put 1 page in a view");
    await back.run(() => {});
    expect(undoCommit).toHaveBeenCalledWith("c0ffee");
  });

  it("does not take back what was written since", async () => {
    const back = await appendView(client(), PAGE, { kind: "table", links: ["One"] });
    await vault.append(PAGE, "Later words");
    await expect(Promise.resolve().then(() => back.run(() => {}))).rejects.toThrow("changed since");
    expect(await text(PAGE)).toContain("Later words");
  });

  it("is refused when it is locked, with the reason, and nothing is written", async () => {
    await expect(appendView(client(), "library/locked.md", { kind: "list", links: ["One"] })).rejects.toThrow("This page is locked");
    expect(await text("library/locked.md")).toBe(FILES["library/locked.md"]);
  });
});

describe("a page that is open", () => {
  const body = FILES[PAGE]!.split("---\n")[2]!;

  it("gets the view in its text, and its own Undo gives it back byte for byte", async () => {
    const note = openNote(h.crepe, body);
    expect(await insertView(h.view(), { kind: "table", links: ["One"] }, PAGE)).toBeNull();
    expect(note.save()).toBe(`${body}\n${VIEW}\n`);
    undo(h.view().state, h.view().dispatch);
    expect(note.save()).toBe(body);
  });

  it("is found by its path", async () => {
    const note = openNote(h.crepe, body);
    const session = new PageSession(client(), PAGE, await vault.read(PAGE), {} as SessionEvents);
    const close = registerPage(session, () => {}, () => {});
    setPageInsert(session, (request) => insertPagesView(h.view(), request));
    expect(await insertView(PAGE, { kind: "table", links: ["One"] })).toBeNull();
    expect(note.save()).toContain(VIEW);
    close();
    expect(await insertView(PAGE, { kind: "table", links: ["One"] })).toContain("cannot be changed");
  });

  it("is refused when it is locked, with the reason", async () => {
    const note = openNote(h.crepe, "Shut\n");
    expect(await insertView(h.view(), { kind: "list", links: ["One"] }, "library/locked.md")).toContain("This page is locked");
    expect(note.save()).toBe("Shut\n");
  });
});

it("links by title, and by path where a title is not enough", () => {
  const { notes } = useWorkspace.getState();
  const at = (path: string) => notes.find((note) => note.path === path)!;
  expect(linksTo(PAGE, [at("library/one.md")])).toEqual(["One"]);
  const [two, other] = linksTo(PAGE, [at("library/two.md"), at("library/other/two.md")]);
  expect(two).not.toBe(other);
});
