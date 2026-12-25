import type { TalkDay } from "@kasten-slides/wasm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { useWorkspace } from "../../workspace/store";
import { giveAgain } from "./again";
import { factsOf, learnTalk, resetTalkFacts, sameTalks, useTalkFacts } from "./facts";
import { deckText, fakeVault, infoOf, loadEngine } from "./fake-vault";
import { fileName, kindOf } from "./files";
import { markOf } from "./open-deck";
import { saveTalk, withTalk } from "./save";
import { talkOf } from "./TalkDayDialog";

const path = infoOf("Tides").path;
const talk: TalkDay = { day: "2026-10-09", time: "10:00", minutes: 15, place: "Room 4" };

beforeAll(loadEngine);
beforeEach(() => {
  localStorage.clear();
  resetTalkFacts();
});

describe("the day of a talk in its deck", () => {
  it("changes nothing else in the file, unknown fields included, and goes away without a trace", () => {
    const plain = deckText("Tides", 1).replace(/\n}\s*$/, ',\n  "fromLater": { "b": 1, "a": [1.50] }\n}\n');
    const dated = withTalk(plain, () => talk).text;
    expect(factsOf(dated)?.talk).toEqual(talk);
    expect(dated).toContain("fromLater");
    expect(withTalk(dated, () => null).text).toBe(withTalk(withTalk(plain, () => talk).text, () => null).text);
    const { present: a, ...before } = JSON.parse(plain) as Record<string, unknown>;
    const { present: b, ...after } = JSON.parse(dated) as Record<string, unknown>;
    expect(after).toEqual(before);
    expect({ ...(b as object), talkDay: undefined }).toEqual({ ...(a as object), talkDay: undefined });
  });

  it("is one save, known at once, and undone by one step", async () => {
    const { client, texts } = fakeVault({ Tides: deckText("Tides", 1) });
    const before = texts.get(path)!;
    useWorkspace.setState({ client });
    const { undo } = await saveTalk(client, path, "deck: set the day of the talk", () => talk);
    expect(client.saveDecks).toHaveBeenCalledTimes(1);
    expect(useTalkFacts.getState().facts.get(path)?.talk).toEqual(talk);
    expect(await undo!.run(() => {})).toBe(true);
    expect(texts.get(path)).toBe(before);
    expect(useTalkFacts.getState().facts.get(path)?.talk).toBeNull();
  });

  it("saves nothing when nothing changed, and says so when the deck changed meanwhile", async () => {
    const { client } = fakeVault({ Tides: deckText("Tides", 1, talk) });
    useWorkspace.setState({ client });
    expect(await saveTalk(client, path, "x", (now) => now)).toEqual({});
    expect(client.saveDecks).not.toHaveBeenCalled();
    client.saveDecks.mockRejectedValueOnce(new Error("disk full"));
    await expect(saveTalk(client, path, "x", () => ({ day: "2026-10-10" }))).rejects.toThrow("disk full");
  });

  it("keeps what the window has no field for", () => {
    const now = { ...talk, first: "d-1", handIn: { file: "a.pdf", at: "2026-10-01T10:00:00Z", mark: "m" }, later: 1 } as TalkDay;
    expect(talkOf(now, "2026-10-10", { place: "Aula" }, { file: "a.pdf", by: "2026-10-08" })).toEqual({ first: "d-1", later: 1, day: "2026-10-10", place: "Aula", handIn: { file: "a.pdf", by: "2026-10-08", at: "2026-10-01T10:00:00Z", mark: "m" } });
    expect(talkOf(now, "2026-10-10", {}, { file: "b.pptx", by: null }).handIn).toEqual({ file: "b.pptx" });
  });
});

describe("a talk given again", () => {
  it("is a deck of its own for the new day; the given one stays as it was, and both are one talk", async () => {
    const { client, texts } = fakeVault({ Tides: deckText("Tides", 1, talk) });
    useWorkspace.setState({ client });
    const before = texts.get(path)!;
    learnTalk("Vault", path, before);
    const made = await giveAgain(client, infoOf("Tides"), { day: "2026-11-02", audience: "the school" });
    expect(texts.get(path)).toBe(before);
    const [old, copy] = [factsOf(before)!, factsOf(texts.get(made)!)!];
    expect(copy.id).not.toBe(old.id);
    expect(copy.talk).toEqual({ day: "2026-11-02", audience: "the school", first: old.id });
    const decks = [infoOf("Tides"), { ...infoOf("Tides"), path: made }];
    expect(sameTalks(decks, useTalkFacts.getState().facts)).toEqual([{ name: "Tides", decks: [decks[1], decks[0]] }]);

    const third = await giveAgain(client, { ...infoOf("Tides"), path: made }, { day: "2026-12-02" });
    expect(factsOf(texts.get(third)!)!.talk!.first).toBe(old.id);
  });
});

describe("a file to hand in", () => {
  it("has a name a file can have", () => {
    expect(fileName(" Smith: tides ")).toBe("Smith tides.pdf");
    expect(fileName("a.PPTX")).toBe("a.PPTX");
    expect(fileName("  ")).toBe("");
    expect([kindOf("a.pptx"), kindOf("a.pdf")]).toEqual(["pptx", "pdf"]);
  });

  it("is still the deck when only the day changed, and no more once a slide did", async () => {
    const { DeckEngine } = await import("@kasten-slides/wasm");
    const engine = DeckEngine.open(deckText("Tides", 1));
    const mark = await markOf(engine.deck);
    engine.apply("set_present", { talkDay: talk });
    expect(await markOf(engine.deck)).toBe(mark);
    engine.apply("delete_slides", { ids: [engine.deck.slides[1]!.id] });
    expect(await markOf(engine.deck)).not.toBe(mark);
    engine.dispose();
  });
});

vi.mock("../events", () => ({ deckFilesChanged: vi.fn() }));
