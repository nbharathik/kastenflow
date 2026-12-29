// Slides kept for use again: where they are kept, what they remember, and that a copy of one takes the look it is asked to.

import { type Deck, DeckEngine } from "@kasten-slides/wasm";
import { beforeAll, describe, expect, it } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { copySlidesTo } from "./copy-slides";
import { KEPT_TITLE, keepSlides, keptDeckOf, keptIn, renameKept, takeOutKept } from "./kept";
import { deckText, loadEngine, notesOf, parsed, ref } from "./test-decks";

beforeAll(loadEngine);

const A = "library/a.deck";
const B = "library/b.deck";
const kept = async (vault: MemoryVault) => {
  const info = keptDeckOf(await vault.decks())!;
  return { path: info.path, all: keptIn(info.path, await parsed(vault, info.path)) };
};

describe("keeping a slide", () => {
  it("makes the deck with the first one, finds it again by its mark after it was renamed, and says where each is from", async () => {
    const vault = new MemoryVault({ [A]: deckText("A", 2), [B]: deckText(KEPT_TITLE, 1) });
    const { path } = await keepSlides(vault, [ref(A, "s-a0001")], ["  The  method "]);
    expect(path).not.toBe(B);
    const file = await vault.deck(path);
    const engine = DeckEngine.open(file.text);
    engine.apply("set_title", { title: "My pieces" });
    await vault.saveDeck(path, engine.save(), file.hash);
    await keepSlides(vault, [ref(A, "s-a0002")]);
    const now = await kept(vault);
    expect(now.path).toBe(path);
    expect(now.all.map((one) => one.name)).toEqual(["The method", expect.any(String)]);
    expect(now.all[0]!.from).toEqual({ deck: A, deckTitle: "A", slide: "s-a0001" });
    expect(await vault.decks()).toHaveLength(3);
  });

  it("is undone as one: the deck goes again with the first slide, and a later one alone", async () => {
    const vault = new MemoryVault({ [A]: deckText("A", 2) });
    const first = await keepSlides(vault, [ref(A, "s-a0001")]);
    const second = await keepSlides(vault, [ref(A, "s-a0002")]);
    await second.undo.run(() => {});
    expect(notesOf(await parsed(vault, first.path))).toEqual(["A 1"]);
    await first.undo.run(() => {});
    expect(await vault.decks()).toHaveLength(1);
  });
});

describe("a kept slide from a deck of another look", () => {
  /** A slide of a dark deck kept, and copied into a light one. */
  async function copied(look: "deck" | "own", between: (vault: MemoryVault, path: string) => Promise<void> = async () => {}): Promise<{ deck: Deck; dark: Deck }> {
    const vault = new MemoryVault({ [A]: deckText("A", 2, "Dark"), [B]: deckText("B", 1) });
    await keepSlides(vault, [ref(A, "s-a0002")]);
    const { path, all } = await kept(vault);
    await between(vault, path);
    await copySlidesTo(vault, [all[0]!.ref], { deck: B }, look);
    return { deck: await parsed(vault, B), dark: await parsed(vault, A) };
  }

  it("takes the look of the deck it goes to as if it came from where it was, and carries nothing of having been kept", async () => {
    const { deck, dark } = await copied("deck");
    expect(deck.slides[1]!.layout).toBe("title-body");
    expect(deck.slides[1]!.elements).toEqual(dark.slides[1]!.elements);
    expect(JSON.stringify(deck)).not.toContain("x-kept");
  });

  it("keeps its own when that is asked for", async () => {
    const { deck } = await copied("own");
    expect(deck.slides[1]!.layout).not.toBe("title-body");
  });

  it("is copied as it stands once it was changed where it is kept", async () => {
    const { deck } = await copied("deck", async (vault, path) => {
      const file = await vault.deck(path);
      const engine = DeckEngine.open(file.text);
      engine.apply("set_notes", { slide: engine.deck.slides[0]!.id, notes: "Said better" });
      await vault.saveDeck(path, engine.save(), file.hash);
    });
    expect(notesOf(deck)).toEqual(["B 1", "Said better"]);
  });

  it("makes a new deck with the layouts a talk needs", async () => {
    const vault = new MemoryVault({ [A]: deckText("A", 2, "Dark") });
    await keepSlides(vault, [ref(A, "s-a0002")]);
    const { path } = await copySlidesTo(vault, [(await kept(vault)).all[0]!.ref], { newDeck: "Talk" }, "deck");
    const [made, dark] = [await parsed(vault, path), await parsed(vault, A)];
    expect(made.theme.colors).toEqual(dark.theme.colors);
    expect(made.theme.layouts.map((layout) => layout.name)).toEqual(expect.arrayContaining(["title", "title-body"]));
    expect(notesOf(made)).toEqual(["A 2"]);
  });
});

describe("the kept ones", () => {
  it("can be renamed, and a copy made before is not touched", async () => {
    const vault = new MemoryVault({ [A]: deckText("A", 1, "Dark"), [B]: deckText("B", 1) });
    await keepSlides(vault, [ref(A, "s-a0001")]);
    const one = (await kept(vault)).all[0]!;
    await copySlidesTo(vault, [one.ref], { deck: B }, "own");
    const copy = (await vault.deck(B)).text;
    const undo = await renameKept(vault, one, "The opening");
    expect((await kept(vault)).all[0]!.name).toBe("The opening");
    expect((await vault.deck(B)).text).toBe(copy);
    await undo!.run(() => {});
    expect((await kept(vault)).all[0]!.name).toBe(one.name);
  });

  it("can be taken out; with the last the deck goes to the trash, and undo brings either back", async () => {
    const vault = new MemoryVault({ [A]: deckText("A", 2) });
    await keepSlides(vault, [ref(A, "s-a0001"), ref(A, "s-a0002")]);
    const { path, all } = await kept(vault);
    const undo = await takeOutKept(vault, path, [all[0]!.ref.slide]);
    expect((await kept(vault)).all).toHaveLength(1);
    await undo.run(() => {});
    expect((await kept(vault)).all).toHaveLength(2);
    const back = await takeOutKept(vault, path, all.map((one) => one.ref.slide));
    expect(keptDeckOf(await vault.decks())).toBeUndefined();
    await back.run(() => {});
    expect((await kept(vault)).all).toHaveLength(2);
  });
});
