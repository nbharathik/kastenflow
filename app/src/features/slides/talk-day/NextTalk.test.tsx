// The section of the next talk as a page has it, with the question after it and the window that sets a day.

import type { TalkDay } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { DeckInfo } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { resetPreviews } from "../previews";
import { useDecks } from "../store";
import { askGiveAgain, askTalkDay, closeTalkRequest, talkDayItem } from "./ask";
import { resetChecked } from "./checked";
import { factsOf, givenDay, resetTalkFacts, useTalkFacts } from "./facts";
import { deckText, fakeVault, infoOf, loadEngine } from "./fake-vault";
import { KeepGiven } from "./KeepGiven";
import { NextTalk } from "./NextTalk";
import { lastRehearsal, resetRehearsed } from "./rehearsed";

const checkDeck = vi.fn(async () => ({ found: ["2 slides without notes"], takes: 17 as number | null, mark: "m" }));
vi.mock("./check", () => ({ checkDeck: () => checkDeck() }));
const list = vi.fn(async (_id: string) => [{ at: new Date(2026, 9, 6, 18).getTime(), totalMs: 17 * 60_000 }]);
vi.mock("../rehearse/store", () => ({ rehearsalStore: () => ({ list }) }));
const present = vi.fn();
const rehearse = vi.fn();
vi.mock("../cards/deck-show", async (original) => ({ ...(await original<object>()), presentDeckAt: (path: string) => present(path), rehearseDeck: (path: string) => rehearse(path) }));

const toast = vi.fn();
const texts: Record<string, string> = {};
const day = (d: string, more: Partial<TalkDay> = {}): TalkDay => ({ day: d, ...more });

beforeAll(async () => {
  // What the window loads when it is asked for is there already: a busy machine takes longer over it than a test waits.
  await Promise.all([loadEngine(), import("./TalkDayDialog"), import("./files"), import("./save"), import("./again")]);
  texts.Plain = deckText("Plain", 1);
  texts.Tides = deckText("Tides", 2, day("2026-10-10", { time: "10:00", minutes: 15, place: "Room 4" }));
  texts.Moon = deckText("Moon", 3, day("2026-10-20"));
  texts.Given = deckText("Given", 4, day("2026-10-06"));
}, 60_000);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 7, 9));
  localStorage.clear();
  for (const reset of [resetPreviews, resetTalkFacts, resetChecked, resetRehearsed, closeTalkRequest]) reset();
  for (const mock of [toast, present, rehearse]) mock.mockReset();
  checkDeck.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useWorkspace.setState({ client: null });
  useDecks.setState({ list: [], loaded: false });
});

function Page({ onKeep }: { onKeep?: (deck: DeckInfo, name: string) => void }) {
  const decks = useDecks((s) => s.list);
  return (
    <>
      <NextTalk decks={decks} />
      <KeepGiven decks={decks} {...(onKeep ? { onKeep } : {})} />
    </>
  );
}

async function open(titles: string[], onKeep?: (deck: DeckInfo, name: string) => void) {
  const vault = fakeVault(Object.fromEntries(titles.map((title) => [title, texts[title]!])));
  useWorkspace.setState({ client: vault.client, toast });
  useDecks.setState({ list: titles.map((title) => infoOf(title)), loaded: true });
  render(<Page {...(onKeep ? { onKeep } : {})} />);
  await waitFor(() => expect(useTalkFacts.getState().facts.size).toBe(titles.length), { timeout: 4000 });
  return vault;
}
const section = () => screen.queryByRole("region", { name: "The next talk" });

describe("the next talk", () => {
  it("is not there while no deck has a day to come", async () => {
    await open(["Plain", "Given"]);
    expect(section()).toBeNull();
  });

  it("shows the next one large, with how it stands, and the others on a line each", async () => {
    await open(["Moon", "Plain", "Tides"]);
    const rows = await waitFor(() => {
      const found = within(section()!).getAllByRole("row");
      expect(found).toHaveLength(2);
      return found;
    });
    expect(rows[0]!.textContent).toContain("In 3 days");
    expect(rows[0]!.textContent).toContain("Room 4");
    await waitFor(() => expect(rows[0]!.textContent).toContain("2 minutes too long"));
    await waitFor(() => expect(rows[0]!.textContent).toContain("Rehearsed yesterday, 17 minutes"));
    expect(rows[0]!.textContent).toContain("2 slides without notes");
    expect(rows[1]!.textContent).toContain("Moon");
    expect(rows[1]!.textContent).toContain("In 13 days");
  });

  it("is there in the first frame the next time, before any deck was read", async () => {
    await open(["Tides"]);
    await waitFor(() => expect(section()!.textContent).toContain("2 minutes too long"));
    cleanup();
    resetTalkFacts();
    resetChecked();
    const { client } = fakeVault({ Tides: texts.Tides! });
    client.deck.mockReturnValue(new Promise(() => {}));
    useWorkspace.setState({ client });
    render(<Page />);
    expect(section()!.textContent).toContain("In 3 days");
    expect(section()!.textContent).toContain("2 minutes too long");
  });

  it("follows the clock past midnight, and is gone once the day is over", async () => {
    await open(["Tides"]);
    await waitFor(() => expect(section()).not.toBeNull());
    vi.setSystemTime(new Date(2026, 9, 10, 0, 1));
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(section()!.textContent).toContain("Today");
    vi.setSystemTime(new Date(2026, 9, 11, 0, 1));
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(section()).toBeNull();
    expect(givenDay(infoOf("Tides"))).toBe("2026-10-10");
  });

  it("rehearses and presents with its buttons and with R and P", async () => {
    await open(["Tides"]);
    await waitFor(() => expect(section()).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Rehearse" }));
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    expect([rehearse.mock.calls.length, present.mock.calls.length]).toEqual([1, 1]);
    const grid = screen.getByRole("grid", { name: "Coming talks" });
    act(() => grid.focus());
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    fireEvent.keyDown(grid, { key: "r" });
    fireEvent.keyDown(grid, { key: "p" });
    expect([rehearse.mock.calls.length, present.mock.calls.length]).toEqual([2, 2]);
    expect(rehearse).toHaveBeenLastCalledWith(infoOf("Tides").path);
  });

  it("says in one line when the slides could not be looked at, and tries again", async () => {
    checkDeck.mockRejectedValueOnce(new Error("no room"));
    await open(["Tides"]);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(section()!.textContent).toContain("2 slides without notes"));
  });

  it("gives the last rehearsal of a deck by its id", async () => {
    expect(await lastRehearsal("d")).toEqual({ at: new Date(2026, 9, 6, 18).getTime(), ms: 17 * 60_000 });
    list.mockResolvedValueOnce([]);
    expect(await lastRehearsal("other")).toBeNull();
  });
});

describe("the question after a talk", () => {
  it("keeps the version once, and does not ask again", async () => {
    const onKeep = vi.fn();
    await open(["Given"], onKeep);
    fireEvent.click(await screen.findByRole("button", { name: "Keep it" }));
    await waitFor(() => expect(onKeep).toHaveBeenCalledWith(expect.objectContaining({ title: "Given" }), expect.stringMatching(/^Given /)));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Keep it" })).toBeNull());
    cleanup();
    render(<Page onKeep={onKeep} />);
    expect(screen.queryByRole("button", { name: "Keep it" })).toBeNull();
  });

  it("names the version in the deck's history when nothing else keeps it", async () => {
    const { client } = await open(["Given"]);
    fireEvent.click(await screen.findByRole("button", { name: "Keep it" }));
    await waitFor(() => expect(client.nameVersion).toHaveBeenCalledWith(infoOf("Given").path, expect.stringMatching(/^Given /)));
  });

  it("takes no for an answer, and stays when keeping failed", async () => {
    const onKeep = vi.fn().mockRejectedValue(new Error("full"));
    await open(["Given"], onKeep);
    fireEvent.click(await screen.findByRole("button", { name: "Keep it" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Not kept: full", "failed"));
    fireEvent.click(screen.getByRole("button", { name: "No" }));
    expect(screen.queryByRole("button", { name: "Keep it" })).toBeNull();
  });
});

describe("setting the day", () => {
  it("reads it as it is typed, takes corrections from the fields, and writes one change", async () => {
    const vault = await open(["Plain"]);
    const item = talkDayItem(infoOf("Plain"), null);
    expect(item).toMatchObject({ label: "Set the day of the talk…" });
    act(() => askTalkDay(infoOf("Plain")));
    const words = await screen.findByRole("textbox", { name: "The talk in words" }, { timeout: 5000 });
    fireEvent.change(words, { target: { value: "Talk on Friday at 10, 15 minutes, Room 4" } });
    expect(document.querySelector(".td-read")!.textContent).toMatch(/15 minutes, Room 4, in 2 days$/);
    const place = screen.getByRole("textbox", { name: "Place" });
    expect((place as HTMLInputElement).value).toBe("Room 4");
    fireEvent.change(place, { target: { value: "Room 5" } });
    // What was put right by hand stays while the words go on.
    fireEvent.change(words, { target: { value: "Talk on Friday at 10, 20 minutes, Room 4" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(vault.client.saveDecks).toHaveBeenCalledTimes(1));
    expect(factsOf(vault.texts.get(infoOf("Plain").path)!)!.talk).toEqual({ day: "2026-10-09", time: "10:00", minutes: 20, place: "Room 5" });
    await waitFor(() => expect(section()?.textContent).toContain("In 2 days"));
    expect(toast).toHaveBeenCalledWith(expect.stringContaining("Plain"), expect.objectContaining({ label: "Undo" }));
  });

  it("gives a talk again, keeping the version that was given first", async () => {
    const keepGiven = vi.fn(async () => {});
    const vault = await open(["Given"]);
    cleanup();
    render(<NextTalk decks={[infoOf("Given")]} keepGiven={keepGiven} givenVersions={async () => []} />);
    act(() => askGiveAgain(infoOf("Given")));
    fireEvent.change(await screen.findByRole("textbox", { name: "The talk in words" }), { target: { value: "20 october, for the school" } });
    fireEvent.click(screen.getByRole("button", { name: "Make the copy" }));
    await waitFor(() => expect(vault.client.createDeck).toHaveBeenCalledTimes(1));
    expect(keepGiven).toHaveBeenCalledTimes(1);
    expect(vault.texts.get(infoOf("Given").path)).toBe(texts.Given);
  });
});
