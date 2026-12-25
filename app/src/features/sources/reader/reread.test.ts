import type { TextContent } from "pdfjs-dist/types/src/display/api";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Highlight } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { wordsOf } from "../pdf/words";
import { useSources } from "../store";
import { PRIMER, sampleVault } from "../test-kit";
import { quoteOnPage, rereadHighlights } from "./reread";

const line = (str: string, y: number) => ({ str, dir: "ltr", width: str.length * 5, height: 10, transform: [10, 0, 0, 10, 72, y], fontName: "f", hasEOL: true });
const content = { items: [line("for the dev vault.", 700), line("Abstract", 686), line("Notes are an exam-", 672), line("ple. The dev", 658), line("vault.", 644)], styles: {}, lang: null } as unknown as TextContent;
const doc = () => ({ numPages: 1, getPage: vi.fn(async () => ({ getTextContent: async () => content })) });

/** As 1.2.5 kept it: line ends glued together. */
const old = (more: Partial<Highlight> = {}): Highlight => ({
  id: "OLD1",
  page: 1,
  rects: [
    [92, 697.8, 162, 707.8],
    [72, 683.8, 112, 693.8],
    [72, 669.8, 162, 679.8],
    [72, 655.8, 92, 665.8],
  ],
  text: "the dev vault.AbstractNotes are an exam-ple.",
  color: "green",
  comment: "My own words.",
  cardId: "CARD",
  created: "2026-09-20T09:12:00Z",
  card: "cards/one.md",
  ...more,
});
const right = "the dev vault. Abstract Notes are an example.";

afterEach(() => vi.restoreAllMocks());

/** The sample vault with these highlights shown, and its answer to a reread. */
async function vaultWith(...highlights: Highlight[]) {
  const vault = await sampleVault();
  useSources.setState({ highlights: { [PRIMER]: highlights } });
  const reread = vi.spyOn(vault, "rereadHighlights").mockImplementation(async (_source, texts) => highlights.map((h) => ({ ...h, text: texts.find((t) => t.id === h.id)?.text ?? h.text })));
  return reread;
}
const shown = () => useSources.getState().highlights[PRIMER]!;

describe("highlights with glued words", () => {
  it("are read again in one call, and keep all else", async () => {
    const other = old({ id: "OLD2", text: "devvault.", rects: [[117, 655.8, 132, 665.8], [72, 641.8, 102, 651.8]], comment: null });
    const reread = await vaultWith(old(), other);
    await rereadHighlights(doc() as never, PRIMER);
    expect(reread).toHaveBeenCalledTimes(1);
    expect(reread).toHaveBeenCalledWith(PRIMER, [
      { id: "OLD1", text: right },
      { id: "OLD2", text: "dev vault." },
    ]);
    expect(shown()).toEqual([{ ...old(), text: right }, { ...other, text: "dev vault." }]);
  });

  it("are left alone when they are right, or not on the page", async () => {
    const reread = await vaultWith(old({ text: right }), old({ id: "OLD2", text: "Quite other words." }));
    await rereadHighlights(doc() as never, PRIMER);
    expect(reread).not.toHaveBeenCalled();
    expect(shown()[1]!.text).toBe("Quite other words.");
  });

  it("does not read a page for quotes on one line", async () => {
    await vaultWith(old({ text: "the dev", rects: [[92, 697.8, 127, 707.8]] }));
    const pdf = doc();
    await rereadHighlights(pdf as never, PRIMER);
    expect(pdf.getPage).not.toHaveBeenCalled();
  });

  it("stay as they were when it fails, without a notice", async () => {
    (await vaultWith(old())).mockRejectedValue(new Error("no"));
    await rereadHighlights(doc() as never, PRIMER);
    expect(shown()).toEqual([old()]);
    expect(useWorkspace.getState().toasts).toEqual([]);
  });

  it("takes the place under the boxes when the words stand there twice", () => {
    const words = wordsOf(content);
    expect(quoteOnPage(words, "devvault.", [[72, 641.8, 102, 651.8]])).toBe("dev vault.");
    expect(quoteOnPage(words, "devvault.", [[400, 10, 420, 20]])).toBeNull();
  });
});
