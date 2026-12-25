// Highlights on a page kept from the web show at once, are taken back by one
// undo, and go back to how they were when they could not be saved.

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TextHighlight } from "../../lib/vault/annotation-types";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { undoLast } from "../workspace/undo";
import { addMark, editMark, onMarks, removeMark, undoMark } from "./page-marks";

const PAGE = "inbox/a.md";
let vault: MemoryVault;
let shown: TextHighlight[];
const saved = () => vault.textHighlights(PAGE);
const texts = () => useWorkspace.getState().toasts.map((t) => t.text);

beforeEach(async () => {
  vault = new MemoryVault({ [PAGE]: "---\nid: 01A\ntitle: A\nurl: https://example.com\n---\nJot it down.\n" });
  await useWorkspace.getState().connect({ client: vault });
  useWorkspace.setState({ toasts: [] });
  shown = [];
  const stop = onMarks((note, change) => {
    if (note === PAGE) shown = change(shown);
  });
  return stop;
});

describe("a highlight on a page kept from the web", () => {
  it("shows before it is saved, and one undo takes it back", async () => {
    const adding = addMark(PAGE, { anchor: { quote: "Jot it down" }, color: "green" });
    expect(shown.map((h) => [h.anchor.quote, h.color])).toEqual([["Jot it down", "green"]]);
    expect(await adding).toBe(true);
    expect(shown.map((h) => h.id)).toEqual((await saved()).map((h) => h.id));
    expect(undoMark("undo")).toBe(true);
    await vi.waitFor(async () => expect(await saved()).toEqual([]));
    await vi.waitFor(() => expect(shown).toEqual([]));
    // Nothing of a highlight's is left to take back.
    expect(undoMark("undo")).toBe(false);
  });

  it("is not left on the page when it could not be saved", async () => {
    vi.spyOn(vault, "addTextHighlight").mockRejectedValueOnce(new Error("The disk is full"));
    expect(await addMark(PAGE, { anchor: { quote: "Jot it down" }, color: "green" })).toBe(false);
    expect(shown).toEqual([]);
    expect(texts()).toEqual(["The highlight was not kept: The disk is full"]);
  });

  it("goes back to its colour when a change fails", async () => {
    await addMark(PAGE, { anchor: { quote: "Jot it down" }, color: "green" });
    vi.spyOn(vault, "editTextHighlight").mockRejectedValueOnce(new Error("no"));
    const changing = editMark(PAGE, shown[0]!.id, { color: "pink" });
    expect(shown[0]!.color).toBe("pink");
    expect(await changing).toBe(false);
    expect(shown[0]!.color).toBe("green");
  });

  it("can be changed while it is still being saved", async () => {
    const adding = addMark(PAGE, { anchor: { quote: "Jot it down" }, color: "green" });
    await editMark(PAGE, shown[0]!.id, { comment: "at once" });
    await adding;
    expect((await saved()).map((h) => h.comment)).toEqual(["at once"]);
    expect(shown.map((h) => h.comment)).toEqual(["at once"]);
  });

  it("comes back whole after Remove and Undo", async () => {
    await addMark(PAGE, { anchor: { quote: "Jot it down" }, color: "green", comment: "why" });
    const before = await saved();
    await removeMark(PAGE, shown[0]!);
    expect(await saved()).toEqual([]);
    expect(texts()).toContain("Removed the highlight");
    await undoLast();
    expect(await saved()).toEqual(before);
    expect(shown.map((h) => h.id)).toEqual(before.map((h) => h.id));
  });
});
