import { beforeAll, describe, expect, it } from "vitest";

import { checkDeck, withoutNotes } from "./check";
import { deckText, fakeVault, infoOf, loadEngine } from "./fake-vault";

beforeAll(loadEngine);

describe("what a talk still needs", () => {
  it("counts the shown slides without notes", () => {
    const slide = (notes: string, hidden = false) => ({ notes, hidden }) as never;
    expect(withoutNotes({ slides: [slide("a"), slide(""), slide(" "), slide("", true)] })).toBe("2 slides without notes");
    expect(withoutNotes({ slides: [slide("a"), slide("")] })).toBe("1 slide without notes");
    expect(withoutNotes({ slides: [slide("")] })).toBe("No slide has notes");
    expect(withoutNotes({ slides: [slide("a")] })).toBeNull();
  });

  it("looks a deck through with the editor's own check, and writes nothing", async () => {
    const { client } = fakeVault({ Tides: deckText("Tides", 1) });
    const { found, mark } = await checkDeck(client, infoOf("Tides").path, new AbortController().signal);
    expect(found.length).toBeGreaterThan(0);
    expect(mark).toMatch(/^[0-9a-f]{16}$/);
    expect(client.saveDecks).not.toHaveBeenCalled();
  }, 30_000);
});
