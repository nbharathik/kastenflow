// Moving, copying and trashing decks from the Slides home: nothing is lost on the way, and one Undo puts everything back.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { DeckEngine, loadSlides } from "@kasten-slides/wasm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { DeckInfo, VaultClient } from "../../lib/vault/types";
import { usePrefs } from "../workspace/prefs";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { duplicateDecks, moveDecks, trashDecks } from "./deck-bulk";
import { deckUi, keepDeckUi } from "./deck-ui";
import { useDecks } from "./store";

let vault: MemoryVault;
let client: VaultClient;

beforeAll(async () => {
  await loadSlides(await readFile(join(import.meta.dirname, "../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm")));
});

function textOf(title: string): string {
  const engine = DeckEngine.create(title, "Light", 1);
  const text = engine.save();
  engine.dispose();
  return text;
}

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault({});
  client = vault as unknown as VaultClient;
  await vault.create({ kind: "project", title: "Trip", date: "2026-10-01" });
  for (const title of ["One", "Two", "Three"]) await vault.createDeck(title, null, textOf(title));
  useWorkspace.setState({ client, notes: await vault.list(), toasts: [], ...derive(initialLayout({ view: "slides" })) });
  usePrefs.setState({ favourites: [] });
  await useDecks.getState().load();
});

const deck = (title: string): DeckInfo => useDecks.getState().list.find((each) => each.title === title)!;
/** Adds a slide to the deck at `path`, as its editor would, and answers the new text. */
async function withSlide(path: string): Promise<string> {
  const file = await vault.deck(path);
  const engine = DeckEngine.open(file.text);
  engine.apply("add_slide", { layout: "title-body" });
  const text = engine.save();
  engine.dispose();
  await vault.saveDeck(path, text, file.hash);
  return text;
}
const places = async () => Object.fromEntries((await vault.decks()).map((each) => [each.title, each.path]));
const undo = async (done: { undo?: (say: () => void) => unknown }) => done.undo!(() => {});

describe("moving decks to a project", () => {
  it("moves the same text, takes its tab and star along, and Undo puts it back where it was", async () => {
    const one = deck("One");
    const { text } = await vault.deck(one.path);
    useWorkspace.setState(derive(initialLayout({ view: "slides", path: one.path })));
    usePrefs.setState({ favourites: [one.path] });
    const done = await moveDecks(client, [one, deck("Two")], "trip", "Trip");
    expect(done.text).toBe("Moved 2 decks to Trip");
    const to = (await places()).One!;
    expect(to).toBe("projects/trip/decks/one.deck");
    expect((await vault.deck(to)).text).toBe(text);
    expect((await vault.decks()).length).toBe(3);
    expect(useWorkspace.getState().place.path).toBe(to);
    expect(usePrefs.getState().favourites).toEqual([to]);

    expect(await undo(done)).toBe(true);
    expect((await places()).One).toBe(one.path);
    expect((await vault.deck(one.path)).text).toBe(text);
    expect((await vault.decks()).length).toBe(3);
    expect(usePrefs.getState().favourites).toEqual([one.path]);
  });

  it("moves a deck that a page shows, and the page still finds it, there and back", async () => {
    const one = deck("One");
    const link = `[slide](kasten:deck/${one.path}?slide=s-1)`;
    const page = await vault.create({ kind: "page", title: "Plan", date: "2026-10-01", body: `![[${one.path}]] ${link}\n` });
    const before = (await vault.read(page.meta.path)).text;
    const done = await moveDecks(client, [one, deck("Two")], "trip", "Trip");
    expect(done.text).toBe("Moved 2 decks to Trip");
    const to = (await places()).One!;
    const { text } = await vault.read(page.meta.path);
    expect(text).toContain(`![[${to}]]`);
    expect(text).toContain(`kasten:deck/${to}?slide=s-1`);
    expect(await undo(done)).toBe(true);
    expect((await vault.read(page.meta.path)).text).toBe(before);
  });

  it("takes the notes page and the state of the window along", async () => {
    const one = deck("One");
    localStorage.setItem("kasten.deckNotes", JSON.stringify({ [one.path]: "n1" }));
    const left = { panel: null, view: "outline" } as never;
    keepDeckUi(one.path, left);
    await moveDecks(client, [one], "trip", "Trip");
    const to = (await places()).One!;
    expect(JSON.parse(localStorage.getItem("kasten.deckNotes")!)[to]).toBe("n1");
    expect(deckUi(to)).toBe(left);
  });

  it("keeps what was written in the deck since when it is taken back", async () => {
    const one = deck("One");
    const done = await moveDecks(client, [one], "trip", "Trip");
    const to = (await places()).One!;
    const newer = await withSlide(to);
    expect(await undo(done)).toBe(true);
    expect((await vault.deck(one.path)).text).toBe(newer);
  });

  it("takes the whole change back with the vault's undo, and moves the deck back when a file was written in since", async () => {
    const [one, two] = [deck("One"), deck("Two")];
    const move = vault.moveDeck.bind(vault);
    const commits: string[] = [];
    const moveDeck = vi.spyOn(vault, "moveDeck").mockImplementation(async (path, project) => ({ ...(await move(path, project)), commit: `c:${path}` }));
    vi.spyOn(vault, "undoCommit").mockImplementation(async (commit) => {
      commits.push(commit);
      if (commit.endsWith(one.path)) return { reverted: [], conflict: { commit, summary: "", path: one.path, detail: "" } };
      await move("projects/trip/decks/two.deck", null);
      return { reverted: [commit], conflict: null };
    });
    const done = await moveDecks(client, [one, two], "trip", "Trip");
    moveDeck.mockClear();
    expect(await undo(done)).toBe(true);
    // The latest first.
    expect(commits).toEqual([`c:${two.path}`, `c:${one.path}`]);
    expect(moveDeck.mock.calls).toEqual([["projects/trip/decks/one.deck", null]]);
    expect((await places()).One).toBe(one.path);
    expect((await places()).Two).toBe(two.path);
  });

  it("says why when a deck cannot be moved, and leaves it where it is", async () => {
    const one = deck("One");
    vi.spyOn(vault, "moveDeck").mockRejectedValueOnce(new Error("held open"));
    const done = await moveDecks(client, [one, deck("Two")], "trip", "Trip");
    expect(done.text).toBe("Moved “Two” to Trip; 1 could not be: held open");
    expect((await places()).One).toBe(one.path);
  });

  it("passes over a deck that is there already", async () => {
    expect((await moveDecks(client, [deck("One")], null, "")).text).toBe("Not in any project");
  });
});

describe("several decks at once", () => {
  it("go to the trash together, and come back together with their stars", async () => {
    const [one, two] = [deck("One"), deck("Two")];
    usePrefs.setState({ favourites: [one.path] });
    const done = await trashDecks(client, [one, two]);
    expect(done.text).toBe("Moved 2 decks to the trash");
    expect(Object.keys(await places())).toEqual(["Three"]);
    expect(await undo(done)).toBe(true);
    expect(Object.keys(await places()).sort()).toEqual(["One", "Three", "Two"]);
    expect(usePrefs.getState().favourites).toEqual([one.path]);
  });

  it("are copied together, and Undo takes only the copies away", async () => {
    const done = await duplicateDecks(client, [deck("One"), deck("Two")]);
    expect(done.text).toBe("Made 2 copies");
    expect(Object.keys(await places()).sort()).toEqual(["One", "One copy", "Three", "Two", "Two copy"]);
    expect(await undo(done)).toBe(true);
    expect(Object.keys(await places()).sort()).toEqual(["One", "Three", "Two"]);
  });
});
