import { describe, expect, it } from "vitest";

import type { NewHighlight } from "../../../lib/vault/source-types";
import { restoreFrom } from "../restore-from";
import { MemoryVault } from "./memory-vault";

const PDF = new TextEncoder().encode("%PDF-1.7 x");
const quote = (page: number, text: string): NewHighlight => ({ page, rects: [[1, 2, 3, 4]], text, color: "yellow" });

async function opened() {
  const vault = new MemoryVault({});
  const source = await vault.importSource("My paper.pdf", PDF);
  return { vault, source };
}

describe("the preview's PDFs", () => {
  it("treats a passage over pages as one highlight and puts it back whole", async () => {
    const { vault, source } = await opened();
    const [a, b] = await vault.addHighlights(source, [quote(1, "one"), quote(2, "two")], true);
    expect(b!.group).toBe(a!.id);
    expect((await vault.sources())[0]!.highlights).toBe(1);
    await vault.editHighlight(source, b!.id, { color: "blue", comment: "Mine" });
    const all = await vault.highlights(source);
    expect(all.map((h) => [h.color, h.comment])).toEqual([["blue", "Mine"], ["blue", null]]);
    await vault.removeHighlight(source, b!.id);
    expect(await vault.highlights(source)).toEqual([]);
    await vault.putBackHighlights(source, all);
    expect(await vault.highlights(source)).toEqual(all);
    await expect(vault.putBackHighlights(source, all)).rejects.toThrow("there already");
  });

  it("reads a quote again only where spaces differ, and its card follows", async () => {
    const { vault, source } = await opened();
    const h = await vault.addHighlight(source, quote(1, "found again.This"));
    const card = await vault.highlightCard(source, h.id, "2026-09-24");
    await vault.rereadHighlights(source, [{ id: h.id, text: "other words" }]);
    expect((await vault.highlights(source))[0]!.text).toBe("found again.This");
    await vault.rereadHighlights(source, [{ id: h.id, text: "found again. This" }]);
    expect((await vault.highlights(source))[0]!.text).toBe("found again. This");
    expect((await vault.read(card.meta.path)).text).toContain("> found again. This\n");
  });

  it("renames a PDF with its highlights, cards and links", async () => {
    const { vault, source } = await opened();
    const h = await vault.addHighlight(source, quote(3, "one"));
    const card = await vault.highlightCard(source, h.id, "2026-09-24");
    const done = await vault.renameSource(source, "Better name");
    expect(done).toMatchObject({ path: "sources/better-name.pdf", title: "Better name", relinked: [card.meta.path] });
    const { text } = await vault.read(card.meta.path);
    expect(text).toContain("source: {file: sources/better-name.pdf, page: 3");
    expect(text).toContain("(../sources/better-name.pdf#page=3&highlight=");
    expect(await vault.readSource(done.path)).toEqual(PDF);
    expect(await vault.highlights(done.path)).toHaveLength(1);
    await expect(vault.readSource(source)).rejects.toThrow();
  });

  it("trashes a PDF as one row and brings it back", async () => {
    const { vault, source } = await opened();
    await vault.addHighlight(source, quote(1, "one"));
    const trashed = await vault.trashSource(source);
    expect(await vault.sources()).toEqual([]);
    expect(await vault.listTrash()).toMatchObject([{ trashed, title: "My paper", original: source }]);
    expect(await vault.readTrashed(trashed)).toBe("> one");
    expect(await restoreFrom(vault, trashed)).toBe(source);
    expect(await vault.highlights(source)).toHaveLength(1);
    expect(await vault.listTrash()).toEqual([]);
  });
});
