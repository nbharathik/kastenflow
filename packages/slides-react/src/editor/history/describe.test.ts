import type { Deck } from "@kasten-slides/wasm";
import { describe, expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { stepSize, versionWords } from "./describe.ts";
import type { DeckVersion } from "./history-host.ts";

const version = (extra: Partial<DeckVersion> = {}): DeckVersion => ({ id: "v", time: 0, author: "You", summary: "deck: edit Talk", ...extra });

async function deckWith(titles: string[]): Promise<Deck> {
  const engine = await newDeck("Talk", "Light");
  for (const title of titles) {
    engine.apply("add_slide", { layout: "title-body", content: { title } });
  }
  return engine.deck;
}

describe("how many slides a step changed", () => {
  it("counts slides added, removed and changed, apart from a change of look", async () => {
    const before = await deckWith(["A", "B", "C"]);
    const after = structuredClone(before);
    const [cover, a, b] = after.slides;
    (a!.elements[0] as { text: { paragraphs: { runs: { t: string }[] }[] } }).text.paragraphs[0]!.runs[0]!.t = "A, changed";
    after.slides = [cover!, a!, b!, { ...structuredClone(b!), id: "s-new" }];
    expect(stepSize(before, after)).toEqual({ changed: 1, added: 1, removed: 1, look: false });
  });

  it("says the look changed when the theme or size did, without calling every slide changed", async () => {
    const before = await deckWith(["A", "B"]);
    const after = structuredClone(before);
    after.theme.colors.accent1 = "#123456";
    expect(stepSize(before, after)).toEqual({ changed: 0, added: 0, removed: 0, look: true });
  });

  it("counts every slide as added for a first version", async () => {
    const after = await deckWith(["A"]);
    expect(stepSize(null, after)).toEqual({ changed: 0, added: 2, removed: 0, look: false });
  });
});

describe("the few words for a version", () => {
  it("names what the host says the step was", () => {
    expect(versionWords(version({ what: "name", label: "Before the committee" }))).toBe("Named “Before the committee”");
    expect(versionWords(version({ what: "create" }))).toBe("Deck created");
    expect(versionWords(version({ what: "import" }))).toBe("Imported");
    expect(versionWords(version({ what: "restore" }))).toBe("Brought back an older version");
  });

  it("counts the slides an ordinary step changed once they are known, and says so plainly until then", () => {
    expect(versionWords(version())).toBe("Changed");
    expect(versionWords(version({ assistant: true }))).toBe("Changed by the assistant");
    expect(versionWords(version(), { changed: 6, added: 0, removed: 0, look: false })).toBe("Changed 6 slides");
    expect(versionWords(version(), { changed: 1, added: 0, removed: 0, look: false })).toBe("Changed 1 slide");
    expect(versionWords(version(), { changed: 2, added: 1, removed: 3, look: false })).toBe("Added 1 slide, removed 3, changed 2");
    expect(versionWords(version(), { changed: 0, added: 0, removed: 0, look: true })).toBe("Changed the theme");
    expect(versionWords(version(), { changed: 4, added: 0, removed: 0, look: true })).toBe("Changed 4 slides and the theme");
    expect(versionWords(version(), { changed: 0, added: 0, removed: 0, look: false })).toBe("No change to the slides");
  });
});
