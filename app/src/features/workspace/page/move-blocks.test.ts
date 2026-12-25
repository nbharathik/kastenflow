// Moving blocks out of a page, and merging pages, as the page's host does it: what was typed is saved first, the lines
// are counted in the saved page, a refusal changes nothing and says why, and one Undo takes the one commit back.

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PickedBlocks } from "../../pages/editor/links";
import { usePageChoice } from "../overlays/page-choice";
import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { mergePages } from "./merge-pages";
import { moveBlockLinks } from "./move-blocks";
import { registerPage } from "./open-page";
import { PageSession } from "./page-session";

const PATH = "library/plan.md";
const OTHER = "library/other.md";
const FILES = {
  [PATH]: "---\nid: PLAN\ntitle: Plan\ntype: page\nx-own: [1,  2]\n---\nOne\n\nTwo  words\n\nThree\n",
  [OTHER]: "---\nid: OTHER\ntitle: Other\ntype: page\n---\nHere already.\n",
  "library/live.md": "---\nid: LIVE\ntitle: Live\ntype: page\nlayout: smart\n---\n",
  "journal/2026/2026-10-01.md": "---\ntype: journal\n---\nDay\n",
};

let vault: MemoryVault;
let session: PageSession;
let reloaded: string[];
const forget: (() => void)[] = [];
const toasts = () => useWorkspace.getState().toasts;
const text = async (path: string) => (await vault.read(path)).text;

/** The block "Two  words", wherever it stands in the saved page. */
const two: PickedBlocks = {
  title: "Two words",
  count: 1,
  lines: (body) => {
    const at = body.split("\n").indexOf("Two  words");
    return at < 0 ? { error: "It is not there." } : { lines: { from: at, to: at } };
  },
};

beforeEach(async () => {
  for (const stop of forget.splice(0)) stop();
  localStorage.clear();
  vault = new MemoryVault(FILES);
  await useWorkspace.getState().connect({ client: vault });
  useWorkspace.setState({ place: { view: "home" }, back: [], forward: [], toasts: [] });
  const none = vi.fn();
  session = new PageSession(vault, PATH, await vault.read(PATH), { onState: none, onNote: none, onRenamed: none, onConflict: none, onMerged: none, onError: none }, 10_000);
  reloaded = [];
  forget.push(registerPage(session, () => void reloaded.push(PATH), () => {}));
});

const move = (how: "new" | "choose") => Promise.resolve(moveBlockLinks(vault, session).moveBlocks!(two, how));

describe("moving blocks", () => {
  it("saves what was typed, moves the lines of the saved page to a new sub-page and shows the page again", async () => {
    session.editBody("Typed just now\n\nOne\n\nTwo  words\n\nThree\n");
    await move("new");
    const saved = await text(PATH);
    expect(saved).toContain("x-own: [1,  2]\n");
    expect(saved.endsWith("\n---\nTyped just now\n\nOne\n\n[[Two words]]\n\nThree\n")).toBe(true);
    const made = useWorkspace.getState().notes.find((n) => n.title === "Two words")!;
    expect(made.parent).toBe("PLAN");
    expect(await text(made.path)).toContain("Two  words\n");
    expect(reloaded).toEqual([PATH]);
    expect(toasts().map((t) => t.text)).toEqual(["Moved 1 block to “Two words”"]);
    // Nothing to take back by a commit: no Undo is offered.
    expect(toasts()[0]!.action).toBeUndefined();
  });

  it("takes back the very commit the move made", async () => {
    const real = vault.moveBlocks.bind(vault);
    vi.spyOn(vault, "moveBlocks").mockImplementation(async (...args) => ({ ...(await real(...args)), commit: "c0ffee" }));
    const undo = vi.spyOn(vault, "undoCommit").mockResolvedValue({ reverted: ["c0ffee"], conflict: null });
    await move("new");
    toasts()[0]!.action!.run();
    await vi.waitFor(() => expect(toasts().map((t) => t.text)).toContain("Moved 1 block back from “Two words”"));
    expect(undo).toHaveBeenCalledWith("c0ffee");
    expect(reloaded).toEqual([PATH, PATH]);
  });

  it("goes to the end of the page chosen, and nowhere when none is", async () => {
    const left = move("choose");
    expect(usePageChoice.getState().question?.leave).toEqual([PATH]);
    usePageChoice.getState().answer(null);
    await left;
    expect(await text(PATH)).toBe(FILES[PATH]);
    const moved = move("choose");
    usePageChoice.getState().answer({ path: OTHER });
    await moved;
    expect(await text(OTHER)).toContain("Here already.\n\nTwo  words\n");
    expect(await text(PATH)).toContain("One\n\n[[Other]]\n\nThree\n");
  });

  it("changes nothing and says why when the lines are not told, the core refuses or the page cannot be saved", async () => {
    const call = vi.spyOn(vault, "moveBlocks");
    await moveBlockLinks(vault, session).moveBlocks!({ ...two, lines: () => ({ error: "It is not there." }) }, "new");
    expect(call).not.toHaveBeenCalled();
    call.mockRejectedValueOnce(new Error("“Plan” changed meanwhile"));
    await move("new");
    vi.spyOn(vault, "saveBody").mockRejectedValueOnce(new Error("disk full"));
    session.editBody("typed");
    await move("new");
    expect(call).toHaveBeenCalledTimes(1);
    expect(await text(PATH)).toBe(FILES[PATH]);
    expect(toasts().map((t) => t.text)).toEqual(expect.arrayContaining(["Nothing was moved: “Plan” changed meanwhile", "The page could not be saved first, so nothing was moved. Try again in a moment."]));
  });
});

describe("merging pages", () => {
  it("puts the page at the end of the one chosen with what was just typed, trashes it and opens the other", async () => {
    session.editBody("One, typed\n");
    useWorkspace.getState().openPath(PATH);
    const done = mergePages([PATH]);
    usePageChoice.getState().answer({ path: OTHER });
    expect(await done).toBe(true);
    expect(await text(OTHER)).toMatch(/Here already\.\n\n#+ Plan\n\nOne, typed\n$/);
    expect(useWorkspace.getState().notes.some((n) => n.path === PATH)).toBe(false);
    expect((await vault.listTrash()).length).toBe(1);
    expect(useWorkspace.getState().place.path).toBe(OTHER);
    expect(toasts().map((t) => t.text)).toEqual(["Merged “Plan” into “Other”"]);
  });

  it("does not leave sub-pages without their page", async () => {
    await vault.create({ kind: "page", title: "Child", date: "2026-10-01", parent: PATH });
    await useWorkspace.getState().refresh();
    expect(await mergePages([PATH])).toBe(false);
    expect(usePageChoice.getState().question).toBeNull();
    expect(toasts().map((t) => t.text)).toEqual(["“Plan” has sub-pages. Move them out of it first, then merge it"]);
  });

  it("leaves a smart page, a journal day and a page nobody chose a target for alone", async () => {
    const call = vi.spyOn(vault, "mergeNotes");
    expect(await mergePages(["journal/2026/2026-10-01.md"])).toBe(false);
    const smart = mergePages([PATH]);
    usePageChoice.getState().answer({ path: "library/live.md" });
    expect(await smart).toBe(false);
    const none = mergePages([PATH]);
    usePageChoice.getState().answer(null);
    expect(await none).toBe(false);
    expect(call).not.toHaveBeenCalled();
    expect(await text(PATH)).toBe(FILES[PATH]);
  });
});
