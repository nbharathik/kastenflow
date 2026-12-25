// The preview's notes page for a PDF is the core's
// (tests/core/source_notes.rs): highlights under their chapters, and only
// what is new added later.

import { describe, expect, it } from "vitest";

import type { NewHighlight, SourceChapter } from "../../../lib/vault/source-types";
import { MemoryVault } from "./memory-vault";

const PDF = new TextEncoder().encode("%PDF-1.7\n1 0 obj << >> endobj\n%%EOF\n");
const SOURCE = "sources/attention-is-all-you-need.pdf";
const DAY = "2026-09-24";
const CHAPTERS: SourceChapter[] = [
  { title: "Introduction", page: 1, depth: 0 },
  { title: "Model", page: 3, depth: 0 },
  { title: "Attention", page: 4, depth: 1 },
];

const quote = (text: string, page: number, comment?: string): NewHighlight => ({ page, rects: [[72, 512, 310, 524]], text, color: "yellow", ...(comment ? { comment } : {}) });

async function vault() {
  let now = Date.UTC(2026, 8, 24, 8, 0, 0);
  const v = new MemoryVault({}, undefined, () => (now += 1000));
  await v.importSource("Attention Is All You Need.pdf", PDF);
  return v;
}

const bodyOf = (text: string) => text.split("---\n").slice(2).join("---\n");

describe("a PDF's notes page", () => {
  it("gathers its highlights under the chapters that hold one", async () => {
    const v = await vault();
    await expect(v.sourceNotes(SOURCE, CHAPTERS, DAY)).rejects.toThrow("Nothing is highlighted in “Attention Is All You Need” yet");
    const late = await v.addHighlight(SOURCE, quote("Late *words*", 4, "Mine"));
    const early = await v.addHighlight(SOURCE, quote("Early words", 1));
    const made = await v.sourceNotes(SOURCE, CHAPTERS, DAY);
    expect(made).toMatchObject({ created: true, added: 2, note: { meta: { title: "Notes on Attention Is All You Need", path: "library/notes-on-attention-is-all-you-need.md" } } });
    expect(made.note.text).toContain(`\nhighlights_of: ${SOURCE}\n`);
    expect(bodyOf(made.note.text)).toBe(
      `## Introduction\n\n> Early words\n>\n> [page 1](../${SOURCE}#page=1&highlight=${early.id})\n\n## Model\n\n### Attention\n\n> Late \\*words\\*\n>\n> [page 4](../${SOURCE}#page=4&highlight=${late.id})\n\nMine\n`,
    );
    expect(await v.sourceNotes(SOURCE, CHAPTERS, DAY)).toMatchObject({ created: false, added: 0 });
  });

  it("adds only what is new, and a quotation taken off the page stays away", async () => {
    const v = await vault();
    await v.addHighlight(SOURCE, quote("One", 1));
    const { note } = await v.sourceNotes(SOURCE, CHAPTERS, DAY);
    const mine = "## Introduction\n\nMy own words.\n\n## Later thoughts\n\nMore.\n";
    await v.saveBody(note.meta.path, mine, note.hash);
    expect((await v.sourceNotes(SOURCE, CHAPTERS, DAY)).added).toBe(0);
    const two = await v.addHighlight(SOURCE, quote("Two", 2));
    const more = await v.sourceNotes(SOURCE, CHAPTERS, DAY);
    expect(more.added).toBe(1);
    expect(bodyOf(more.note.text)).toBe(mine.replace("words.\n", `words.\n\n> Two\n>\n> [page 2](../${SOURCE}#page=2&highlight=${two.id})\n`));
  });
});
