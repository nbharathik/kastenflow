// Slides copied from one deck into another: what comes along, that it is one change with one undo, and that a deck that is open or that
// changes meanwhile loses nothing.

import { EditorSession } from "@kasten-slides/react";
import { DeckEngine } from "@kasten-slides/wasm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { registerWriter } from "../../workspace/page/open-page";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { kastenHost } from "../kasten-host";
import { copySlides, copySlidesTo } from "./copy-slides";
import { noteOpenDeck } from "./open-decks";
import { deckText, loadEngine, notesOf, parsed, ref } from "./test-decks";

beforeAll(loadEngine);
beforeEach(() => useWorkspace.setState({ toasts: [] }));

const A = "library/a.deck";
const B = "library/b.deck";
const vaultOf = (decks: Record<string, string>) => new MemoryVault(decks);

describe("copying slides between decks that are not open", () => {
  it("puts them at the end in the order asked for, with their pictures and animations by name, as one change that one undo takes back", async () => {
    const picture = { type: "image", id: "e-pic", src: "assets/chart.anim.svg", x: 10, y: 10, w: 100, h: 80 };
    const vault = vaultOf({ [A]: deckText("A", 3, "Light", (d) => void d.slides[1]!.elements.push(picture as never)), [B]: deckText("B", 2) });
    const before = (await vault.deck(B)).text;
    const { slides, undo } = await copySlides(vault, [ref(A, "s-a0003"), ref(A, "s-a0002")], { deck: B }, "deck");
    const after = await parsed(vault, B);
    expect(notesOf(after)).toEqual(["B 1", "B 2", "A 3", "A 2"]);
    expect(after.slides.slice(2).map((slide) => slide.id)).toEqual(slides);
    expect(after.slides[3]!.elements).toContainEqual(expect.objectContaining({ src: "assets/chart.anim.svg" }));
    expect(notesOf(await parsed(vault, A))).toEqual(["A 1", "A 2", "A 3"]);
    expect(await undo.run(() => {})).toBe(true);
    expect((await vault.deck(B)).text).toBe(before);
  });

  it("takes the look of the deck it goes to, or keeps its own", async () => {
    const decks = { [A]: deckText("A", 2, "Dark"), [B]: deckText("B", 1) };
    const plain = vaultOf({ ...decks });
    await copySlidesTo(plain, [ref(A, "s-a0002")], { deck: B }, "deck");
    const own = vaultOf({ ...decks });
    await copySlidesTo(own, [ref(A, "s-a0002")], { deck: B }, "own");
    const [taken, kept] = [await parsed(plain, B), await parsed(own, B)];
    expect(taken.theme.layouts).toHaveLength(JSON.parse(decks[B]).theme.layouts.length);
    expect(taken.slides[1]!.layout).toBe("title-body");
    expect(kept.theme.layouts.length).toBeGreaterThan(taken.theme.layouts.length);
    expect(kept.slides[1]!.layout).not.toBe("title-body");
    expect(kept.theme.colors).toEqual(taken.theme.colors);
  });

  it("copies all or none: a slide that is gone is named and nothing is written", async () => {
    const vault = vaultOf({ [A]: deckText("A", 2), [B]: deckText("B", 1) });
    const before = (await vault.deck(B)).text;
    await expect(copySlidesTo(vault, [ref(A, "s-a0001"), { ...ref(A, "s-gone"), title: "Results" }], { deck: B }, "deck")).rejects.toThrow("“Results” is no longer in “A”.");
    expect((await vault.deck(B)).text).toBe(before);
  });

  it("works on what the file says when it changes under the copy, and writes no conflict copy", async () => {
    const vault = vaultOf({ [A]: deckText("A", 1), [B]: deckText("B", 1) });
    const saveDecks = vault.saveDecks.bind(vault);
    let first = true;
    vault.saveDecks = async (request) => {
      if (first) {
        first = false;
        const now = await vault.deck(B);
        await vault.saveDeck(B, deckText("B", 2), now.hash);
      }
      return saveDecks(request);
    };
    await copySlidesTo(vault, [ref(A, "s-a0001")], { deck: B }, "deck");
    expect(notesOf(await parsed(vault, B))).toEqual(["B 1", "B 2", "A 1"]);
    expect(await vault.decks()).toHaveLength(2);
  });

  it("does not undo over a later change", async () => {
    const vault = vaultOf({ [A]: deckText("A", 1), [B]: deckText("B", 1) });
    const { undo } = await copySlides(vault, [ref(A, "s-a0001")], { deck: B }, "deck");
    const now = await vault.deck(B);
    await vault.saveDeck(B, deckText("B", 3), now.hash);
    expect(await undo.fits?.()).toBe(false);
    await expect(undo.run(() => {})).rejects.toThrow("changed since");
    expect(notesOf(await parsed(vault, B))).toHaveLength(3);
  });
});

describe("a script's mark", () => {
  const marked = () => deckText("A", 2, "Light", (d) => void Object.assign(d.slides[0]!, { "x-script": { name: "results", at: 1, sig: "x" } }));

  it("stays behind when the slide goes into a deck that has not that script", async () => {
    const vault = vaultOf({ [A]: marked(), [B]: deckText("B", 1) });
    await copySlidesTo(vault, [ref(A, "s-a0001")], { deck: B }, "deck");
    expect((await vault.deck(B)).text).not.toContain("x-script");
  });

  it("goes along into a new deck, with the scripts copied beside it", async () => {
    const vault = vaultOf({ [A]: marked() });
    const asked: unknown[] = [];
    const createDeck = vault.createDeck.bind(vault);
    vault.createDeck = (title: string, project: string | null, text: string, from?: string) => (asked.push(from), createDeck(title, project, text));
    const { path } = await copySlidesTo(vault, [ref(A, "s-a0001")], { newDeck: "Talk" }, "deck");
    expect((await vault.deck(path)).text).toContain("x-script");
    expect(asked).toEqual([A]);
  });
});

describe("copying into a new deck", () => {
  it("has the look of the first slide's deck and only the slides asked for; undo puts the deck in the trash", async () => {
    const vault = vaultOf({ [A]: deckText("A", 3, "Dark"), [B]: deckText("B", 2) });
    const { path, slides, undo } = await copySlides(vault, [ref(A, "s-a0002"), ref(B, "s-b0001")], { newDeck: " Best of " }, "deck");
    const made = await parsed(vault, path);
    expect(made.title).toBe("Best of");
    expect(notesOf(made)).toEqual(["A 2", "B 1"]);
    expect(made.slides.map((slide) => slide.id)).toEqual(slides);
    expect(made.id).not.toBe((await parsed(vault, A)).id);
    expect(made.theme.colors).toEqual((await parsed(vault, A)).theme.colors);
    expect(await undo.run(() => {})).toBe(true);
    expect((await vault.decks()).map((deck) => deck.path)).toEqual([A, B]);
  });
});

describe("copying into a deck that is open", () => {
  async function opened(vault: MemoryVault) {
    const file = await vault.deck(B);
    const session = new EditorSession(DeckEngine.open(file.text), kastenHost(vault, B, file.hash, () => {}), { saveDelay: 60_000 });
    const stop = [noteOpenDeck(B, session), registerWriter({ file: () => ({ path: B, title: "B" }), flush: () => session.flush(), unsaved: () => session.unsaved, words: () => "" })];
    return { session, close: () => stop.forEach((each) => each()) };
  }

  it("goes through its editor: what is typed there stays, and one undo takes the slides back", async () => {
    const vault = vaultOf({ [A]: deckText("A", 2), [B]: deckText("B", 1) });
    const { session, close } = await opened(vault);
    session.core.apply("set_title", { title: "Typed just now" });
    const { undo } = await copySlides(vault, [ref(A, "s-a0001"), ref(A, "s-a0002")], { deck: B }, "deck");
    expect(notesOf(session.deck)).toEqual(["B 1", "A 1", "A 2"]);
    expect(notesOf(await parsed(vault, B))).toEqual(["B 1", "A 1", "A 2"]);
    expect((await parsed(vault, B)).title).toBe("Typed just now");
    expect(await undo.run(() => {})).toBe(true);
    expect(notesOf(session.deck)).toEqual(["B 1"]);
    expect(session.deck.title).toBe("Typed just now");
    expect(notesOf(await parsed(vault, B))).toEqual(["B 1"]);
    close();
  });

  it("can be taken back in the editor itself, and then the notice's undo no longer fits", async () => {
    const vault = vaultOf({ [A]: deckText("A", 1), [B]: deckText("B", 1) });
    const { session, close } = await opened(vault);
    const { undo } = await copySlides(vault, [ref(A, "s-a0001")], { deck: B }, "deck");
    session.undo();
    expect(notesOf(session.deck)).toEqual(["B 1"]);
    expect(await undo.fits?.()).toBe(false);
    close();
  });

  it("can still be undone after the tab was closed", async () => {
    const vault = vaultOf({ [A]: deckText("A", 1), [B]: deckText("B", 1) });
    const { close } = await opened(vault);
    const { undo } = await copySlides(vault, [ref(A, "s-a0001")], { deck: B }, "deck");
    close();
    expect(await undo.run(() => {})).toBe(true);
    expect(notesOf(await parsed(vault, B))).toEqual(["B 1"]);
  });
});

describe("sources", () => {
  it("come along: the citation keeps the key it is looked up by in the vault", async () => {
    const vault = new MemoryVault({
      "library/a.deck": deckText("A", 1, "Light", (deck) => deck.slides[0]!.elements.push({ type: "citation", id: "e-cite0001", x: 60, y: 480, w: 400, h: 30, keys: ["vaswani2017"] } as never)),
      "library/b.deck": deckText("B", 1),
    });
    await copySlidesTo(vault, [ref("library/a.deck", "s-a0001")], { deck: "library/b.deck" }, "deck");
    const deck = await parsed(vault, "library/b.deck");
    expect(deck.slides[1]!.elements.at(-1)).toMatchObject({ type: "citation", keys: ["vaswani2017"] });
  });
});
