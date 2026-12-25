import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Highlight } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { redoLast, undoLast } from "../workspace/undo";
import { useSources } from "./store";
import { FIRST, PRIMER, sampleVault, SECOND } from "./test-kit";

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("the sources store", () => {
  it("reads every source and its highlights at once", async () => {
    await sampleVault();
    await useSources.getState().loadAll();
    const { list, highlights } = useSources.getState();
    expect(list!.map((s) => [s.title, s.highlights])).toEqual([["A Zettelkasten primer", 3]]);
    expect(highlights[PRIMER]!.map((h) => h.page)).toEqual([1, 1, 2]);
  });

  it("adds, changes and removes highlights, counting them in the list", async () => {
    await sampleVault();
    await useSources.getState().loadAll();
    const added = await useSources.getState().add(PRIMER, { page: 2, rects: [[72, 500, 300, 512]], text: "Read old notes", color: "blue" });
    expect(useSources.getState().list![0]!.highlights).toBe(4);
    await useSources.getState().edit(PRIMER, added!.id, { comment: "Weekly." });
    expect(useSources.getState().highlights[PRIMER]!.at(-1)!.comment).toBe("Weekly.");
    await useSources.getState().remove(PRIMER, added!.id);
    expect(useSources.getState().highlights[PRIMER]).toHaveLength(3);
    expect(useSources.getState().list![0]!.highlights).toBe(3);
  });

  it("makes a card, which the workspace then knows", async () => {
    await sampleVault();
    await useSources.getState().load(PRIMER);
    const card = await useSources.getState().card(PRIMER, FIRST);
    expect(card!.meta.kind).toBe("highlight");
    expect(useSources.getState().highlights[PRIMER]![0]!.card).toBe(card!.meta.path);
    expect(useWorkspace.getState().notes.some((n) => n.path === card!.meta.path)).toBe(true);
  });

  it("says so when a change is refused", async () => {
    await sampleVault();
    expect(await useSources.getState().add(PRIMER, { page: 0, rects: [], text: "", color: "yellow" })).toBeNull();
    expect(useWorkspace.getState().toasts.at(-1)!.text).toContain("The highlight was not kept");
  });

  it("shows a highlight at once, and takes it away again when it was not kept", async () => {
    await sampleVault();
    await useSources.getState().loadAll();
    const client = useWorkspace.getState().client!;
    let fail!: (err: Error) => void;
    vi.spyOn(client, "addHighlight").mockReturnValue(new Promise((_, reject) => (fail = reject)));
    const adding = useSources.getState().add(PRIMER, { page: 2, rects: [[72, 500, 300, 512]], text: "On its way", color: "blue" });
    expect(useSources.getState().highlights[PRIMER]!.at(-1)!.text).toBe("On its way");
    // A read of the file meanwhile does not have it yet, and does not lose it.
    await useSources.getState().load(PRIMER);
    expect(useSources.getState().highlights[PRIMER]!.at(-1)!.text).toBe("On its way");
    fail(new Error("the disk is full"));
    expect(await adding).toBeNull();
    expect(useSources.getState().highlights[PRIMER]!.map((h) => h.text)).not.toContain("On its way");
    expect(useWorkspace.getState().toasts.at(-1)!.text).toContain("the disk is full");
  });

  it("waits for the vault's id when a highlight just made is commented", async () => {
    await sampleVault();
    await useSources.getState().loadAll();
    const adding = useSources.getState().add(PRIMER, { page: 2, rects: [[72, 500, 300, 512]], text: "Quick", color: "blue" });
    const shown = useSources.getState().highlights[PRIMER]!.at(-1)!;
    const edited = await useSources.getState().edit(PRIMER, shown.id, { comment: "Typed at once" });
    expect(edited!.id).toBe((await adding)!.id);
    expect(useSources.getState().highlights[PRIMER]!.filter((h) => h.text === "Quick").map((h) => h.comment)).toEqual(["Typed at once"]);
  });

  it("puts a comment back when it was not saved", async () => {
    await sampleVault();
    await useSources.getState().loadAll();
    vi.spyOn(useWorkspace.getState().client!, "editHighlight").mockRejectedValue(new Error("held open"));
    const was = useSources.getState().highlights[PRIMER]![0]!;
    expect(await useSources.getState().edit(PRIMER, FIRST, { comment: "Lost?", color: "pink" })).toBeNull();
    expect(useSources.getState().highlights[PRIMER]![0]).toEqual(was);
  });

  it("removes every part of a passage over two pages, and Undo gives them all back", async () => {
    await sampleVault();
    await useSources.getState().loadAll();
    const client = useWorkspace.getState().client!;
    const parts: Highlight[] = useSources.getState().highlights[PRIMER]!.slice(1).map((h) => ({ ...h, group: SECOND }));
    useSources.setState((s) => ({ highlights: { [PRIMER]: [s.highlights[PRIMER]![0]!, ...parts] } }));
    const removed = vi.spyOn(client, "removeHighlight").mockResolvedValue();
    const back = vi.spyOn(client, "putBackHighlights").mockResolvedValue();
    // Asked of its second part, it is the whole passage.
    expect(await useSources.getState().remove(PRIMER, parts[1]!.id)).toBe(true);
    expect(removed).toHaveBeenCalledWith(PRIMER, SECOND);
    expect(useSources.getState().highlights[PRIMER]!.map((h) => h.id)).toEqual([FIRST]);
    await undoLast();
    expect(back).toHaveBeenCalledWith(PRIMER, parts);
    expect(useSources.getState().highlights[PRIMER]).toHaveLength(3);
  });

  it("takes back the passage just highlighted, but not once it was written on", async () => {
    await sampleVault();
    await useSources.getState().loadAll();
    const { addParts, edit } = useSources.getState();
    const texts = () => useSources.getState().highlights[PRIMER]!.map((h) => h.text);
    const before = texts();
    const parts = [1, 2].map((page) => ({ page, rects: [[72, 500, 300, 512]] as [number, number, number, number][], text: `Part ${page}`, color: "blue" as const }));
    await addParts(PRIMER, parts);
    await undoLast();
    expect(texts()).toEqual(before);
    await redoLast();
    expect(texts()).toEqual([...before, "Part 1", "Part 2"]);
    await edit(PRIMER, useSources.getState().highlights[PRIMER]!.at(-2)!.id, { comment: "Mine" });
    await undoLast();
    expect(texts()).toEqual([...before, "Part 1", "Part 2"]);
  });

  it("lets a PDF open whose highlights file cannot be read, and keeps the reason", async () => {
    await sampleVault();
    vi.spyOn(useWorkspace.getState().client!, "highlights").mockRejectedValue(new Error("line 3 is broken"));
    await useSources.getState().load(PRIMER);
    expect(useSources.getState().highlights[PRIMER]).toEqual([]);
    expect(useSources.getState().problems[PRIMER]).toBe("line 3 is broken");
    vi.restoreAllMocks();
    await useSources.getState().load(PRIMER);
    expect(useSources.getState().problems[PRIMER]).toBeUndefined();
  });

  it("moves the open tab with a renamed PDF, and closes that of a trashed one until Undo", async () => {
    await sampleVault();
    await useSources.getState().loadAll();
    const client = useWorkspace.getState().client!;
    const [source] = useSources.getState().list!;
    const to = "sources/primer.pdf";
    useWorkspace.getState().go({ view: "highlights", path: PRIMER });
    vi.spyOn(client, "renameSource").mockResolvedValue({ path: to, title: "Primer", relinked: [], commit: null });
    const all = vi.spyOn(client, "allHighlights").mockResolvedValue([{ source: { ...source!, path: to, title: "Primer" }, highlights: [] }]);
    expect(await useSources.getState().rename(PRIMER, "Primer")).toBe(to);
    expect(useWorkspace.getState().place.path).toBe(to);
    expect(useSources.getState().highlights[PRIMER]).toBeUndefined();

    vi.spyOn(client, "trashSource").mockResolvedValue("trash/primer.pdf");
    vi.spyOn(client, "listTrash").mockRejectedValue(new Error("not now"));
    const restored = vi.spyOn(client, "restoreSource").mockResolvedValue(to);
    all.mockClear();
    expect(await useSources.getState().trash(to)).toBe(true);
    expect(useWorkspace.getState().place.path).not.toBe(to);
    expect(useSources.getState().list).toEqual([]);
    await undoLast();
    expect(restored).toHaveBeenCalledWith("trash/primer.pdf");
    expect(useSources.getState().list!.map((s) => s.path)).toEqual([to]);
  });
});
