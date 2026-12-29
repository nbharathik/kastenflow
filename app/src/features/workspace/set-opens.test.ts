// "Always open in" writes one key of one file. What pages inside say for themselves
// is cleared only when that is asked, all of it with one Undo.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { registerPage } from "./page/open-page";
import { PageSession, type SessionEvents } from "./page/page-session";
import { MemoryVault } from "./preview/memory-vault";
import { clearInside, setOpens } from "./set-opens";
import { useWorkspace } from "./store";
import { noteAt } from "./tree";
import { forgetSteps, undoLast } from "./undo";

const PROJECT = "projects/toolbim/_project.md";
const SEED: Record<string, string> = {
  [PROJECT]: "---\nid: 01K5Y2WE1C0MEPAGE000000001\ntitle: ToolBIM\ntype: project\nmine: [a,  b] # kept\n---\nAbout.\n",
  "projects/toolbim/pages/a.md": "---\nid: 01K5Y2WE1C0MEPAGE000000002\ntitle: A\nopens: tab\n---\nOne.\n",
  "projects/toolbim/pages/b.md": "---\nid: 01K5Y2WE1C0MEPAGE000000003\ntitle: B\nopens: right\n---\nTwo.\n",
  "projects/toolbim/pages/odd.md": "---\nid: 01K5Y2WE1C0MEPAGE000000004\ntitle: Odd\nopens: popup\n---\nThree.\n",
  "library/else.md": "---\ntitle: Else\nopens: tab\n---\nFour.\n",
};
const [A, B, ODD] = ["projects/toolbim/pages/a.md", "projects/toolbim/pages/b.md", "projects/toolbim/pages/odd.md"] as const;

let vault: MemoryVault;
let forget = () => {};
const state = () => useWorkspace.getState();
const note = (path: string) => noteAt(state().notes, path)!;
const files = async () => Object.fromEntries(await Promise.all(Object.keys(SEED).map(async (path) => [path, (await vault.read(path)).text] as const)));
/** The files that are not as they were, but for the time of the last change. */
const changed = async (before: Record<string, string>) => {
  const plain = (text: string) => text.replace(/^updated: .*\n/m, "");
  return Object.entries(await files()).flatMap(([path, text]) => (plain(text) === plain(before[path]!) ? [] : [path]));
};
const texts = () => state().toasts.map((t) => t.text);

beforeEach(async () => {
  forgetSteps();
  vault = new MemoryVault({ ...SEED });
  useWorkspace.setState({ client: vault, notes: await vault.list(), toasts: [] });
});
afterEach(() => {
  forget();
  forget = () => {};
});

describe("setting where a project's pages open", () => {
  it("changes the project's file and leaves every other byte for byte", async () => {
    expect(await setOpens(note(PROJECT), "peek-side")).toBe(true);
    const { [PROJECT]: own, ...others } = await files();
    const { [PROJECT]: seeded, ...before } = SEED;
    expect(others).toEqual(before);
    expect(own).toContain("\nopens: peek-side\n");
    expect(own!.replace(/^(opens|updated): .*\n/gm, "")).toBe(seeded);
    expect(note(PROJECT).opens).toBe("peek-side");
  });

  it("clears it again, and Undo brings back what it was", async () => {
    await setOpens(note(PROJECT), "right");
    await setOpens(note(PROJECT), null);
    expect(await changed(SEED)).toEqual([]);
    await undoLast();
    expect((await files())[PROJECT]).toContain("\nopens: right\n");
    await undoLast();
    expect(await changed(SEED)).toEqual([]);
  });

  it("names the pages that open their own way, and clears those only when asked, with one Undo", async () => {
    await setOpens(note(PROJECT), "peek-side");
    expect(texts()).toEqual(["Pages inside “ToolBIM” open in a side peek", "2 pages inside open their own way"]);
    const set = await files();
    const offer = state().toasts[1]!.action!;
    expect(offer.label).toBe("Use it for them too");

    await offer.run();
    expect(await changed(set)).toEqual([A, B]);
    expect((await files())[A]).not.toContain("opens");
    // A word that is not known here is no choice, and is not touched.
    expect((await files())[ODD]).toBe(SEED[ODD]);

    await undoLast();
    expect(await changed(set)).toEqual([]);
    expect([note(A).opens, note(B).opens, note(PROJECT).opens]).toEqual(["tab", "right", "peek-side"]);
  });

  it("does not clear anything from a notice whose choice was undone since", async () => {
    await setOpens(note(PROJECT), "peek-side");
    const offer = state().toasts[1]!.action!;
    await undoLast();
    await offer.run();
    expect(await changed(SEED)).toEqual([]);
  });

  it("clears them as one commit where the vault can, which the one Undo takes back", async () => {
    const run = vi.spyOn(vault, "runBatch").mockResolvedValue({ changes: 2, results: [], commit: "c1" });
    const back = vi.spyOn(vault, "undoCommit").mockResolvedValue({ conflict: null } as never);
    const one = vi.spyOn(vault, "setMeta");
    expect(await clearInside(note(PROJECT))).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0]![0]).toEqual([A, B].map((path) => ({ kind: "set_note_meta", path, key: "opens", value: null })));
    expect(one).not.toHaveBeenCalled();
    await undoLast();
    expect(back).toHaveBeenCalledWith("c1");
  });

  it("changes nothing when the vault refuses the whole batch, and says why", async () => {
    vi.spyOn(vault, "runBatch").mockRejectedValue(new Error("A page changed since you read it"));
    expect(await clearInside(note(PROJECT))).toBe(false);
    expect(await files()).toEqual(SEED);
    expect(state().toasts.at(-1)).toMatchObject({ failed: true, text: "A page changed since you read it" });
  });
});

describe("a page", () => {
  it("that is open keeps what is typed in it: the words are saved with the choice", async () => {
    const events = { onState: vi.fn(), onNote: (n) => state().noteChanged(n.meta), onRenamed: vi.fn(), onConflict: vi.fn(), onMerged: vi.fn(), onError: vi.fn() } satisfies SessionEvents;
    const session = new PageSession(vault, A, await vault.read(A), events, 10_000);
    forget = registerPage(session, () => {}, () => {});
    session.editBody("One, and more.\n");
    await clearInside(note(PROJECT));
    const text = (await files())[A]!;
    expect(text).toContain("One, and more.\n");
    expect(text).not.toContain("opens");
    await undoLast();
    expect((await files())[A]).toContain("\nopens: tab\n");
    expect((await files())[A]).toContain("One, and more.\n");
  });

  it("with a word not known here is changed as a commit, so that Undo can bring the word back", async () => {
    const run = vi.spyOn(vault, "runBatch").mockResolvedValue({ changes: 1, results: [], commit: "c2" });
    const back = vi.spyOn(vault, "undoCommit").mockResolvedValue({ conflict: null } as never);
    await setOpens(note(ODD), "tab");
    expect(run.mock.calls[0]![0]).toEqual([{ kind: "set_note_meta", path: ODD, key: "opens", value: "tab" }]);
    await undoLast();
    expect(back).toHaveBeenCalledWith("c2");
  });
});
