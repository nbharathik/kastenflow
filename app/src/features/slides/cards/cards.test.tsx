// The cards of the Slides page: leafing with the pointer and by keyboard, opening a deck at the slide shown, the pictures that are kept,
// presenting and rehearsing by key, and the one line for what waits.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { type Deck, DeckEngine, loadSlides } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { DeckInfo, Proposal, VaultClient } from "../../../lib/vault/types";
import { useReview } from "../../review/store";
import { usePrefs } from "../../workspace/prefs";
import { useWorkspace } from "../../workspace/store";
import { openVaultWindow } from "../../workspace/vault-window";
import { deckUi, keepDeckUi, leftAt, resetDeckUi } from "../deck-ui";
import { resetPreviews } from "../previews";
import { SlidesHome } from "../SlidesHome";
import { useDecks } from "../store";
import { closeLeaf, leafThrough, useLeaf } from "./leaf";
import { DeckPicture } from "./DeckPicture";
import { drawPicturesWith } from "./make-pictures";
import { resetPictures } from "./pictures";
import { usePutAway } from "./put-away";
import { resetWaiting } from "./waiting";

const show = vi.hoisted(() => ({ presentDeckAt: vi.fn(), rehearseDeck: vi.fn(), exportDeck: vi.fn() }));
vi.mock("./deck-show", async (original) => ({ ...(await original<typeof import("./deck-show")>()), ...show }));

const PATH = "library/lamps.deck";
const INFO: DeckInfo = { path: PATH, title: "Lamps", project: null, slides: 4, modified: 10, size: 100, problem: null };
let deck: Deck;
const openPath = vi.fn();
const toast = vi.fn();

beforeAll(async () => {
  await loadSlides(await readFile(join(import.meta.dirname, "../../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm")));
  const engine = DeckEngine.create("Lamps", "Light", 1, { size: { w: 960, h: 540 } });
  const text = engine.save();
  engine.dispose();
  const made = JSON.parse(text) as Deck;
  deck = { ...made, slides: ["a", "b", "c", "d"].map((id) => ({ ...made.slides[0]!, id, comments: [] })) };
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 400 });
});

beforeEach(() => {
  localStorage.clear();
  openVaultWindow(`vault-${Math.random()}`);
  resetPreviews();
  resetDeckUi();
  resetPictures();
  resetWaiting();
  usePutAway.setState({ vault: null, away: {} });
  useReview.setState({ proposals: [] });
  useDecks.setState({ list: [], loaded: false, creating: false, draftProject: null });
  usePrefs.setState({ singleKeys: true });
  for (const mock of [openPath, toast, ...Object.values(show)]) mock.mockReset();
  // Every card is in view.
  vi.stubGlobal("IntersectionObserver", undefined);
  URL.createObjectURL = vi.fn((blob: Blob) => `blob:${blob.size}`);
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  closeLeaf(false);
  vi.unstubAllGlobals();
  drawPicturesWith(null);
  useWorkspace.setState({ client: null });
});

const clientOf = (held: () => Deck) => ({ decks: async () => [INFO], deck: async () => ({ path: PATH, text: JSON.stringify(held()), hash: "h", modified: 10 }), agentsNow: async () => ({ agents: [], together: [] }) }) as unknown as VaultClient;

async function home(held: () => Deck = () => deck) {
  useWorkspace.setState({ client: clientOf(held), openPath, toast, notes: [], recent: [] });
  render(<SlidesHome />);
  await waitFor(() => expect(thumb().dataset.slideShown).toBeDefined());
}

const thumb = () => document.querySelector<HTMLElement>(".sh-thumb")!;
const grid = () => screen.getByRole("grid", { name: "Decks" });

/** Puts the pointer at this part of the picture's width. */
function point(part: number, pointerType = "mouse") {
  thumb().getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 225 }) as DOMRect;
  const event = new MouseEvent("pointermove", { bubbles: true, clientX: 100 + 400 * part });
  Object.defineProperties(event, { pointerType: { value: pointerType }, movementX: { value: 3 }, movementY: { value: 0 } });
  fireEvent(thumb(), event);
}

describe("leafing with the pointer", () => {
  it("goes through the slides from left to right, and gives the card its own slide back", async () => {
    await home();
    expect(thumb().dataset.slideShown).toBe("1");
    point(0.3);
    expect(thumb().dataset.slideShown).toBe("2");
    expect(document.querySelector<HTMLElement>(".sh-leaf")!.style.left).toBe("25%");
    point(0.99);
    expect(thumb().dataset.slideShown).toBe("4");
    fireEvent.pointerLeave(thumb());
    expect(thumb().dataset.slideShown).toBe("1");
    expect(document.querySelector(".sh-leaf")).toBeNull();
  });

  it("opens the deck at the slide shown", async () => {
    await home();
    point(0.6);
    fireEvent.click(thumb());
    expect(leftAt(PATH)).toEqual({ slide: "c", at: 2 });
    expect(deckUi(PATH)?.slideId).toBe("c");
    expect(openPath).toHaveBeenCalledExactlyOnceWith(PATH, "here");
  });

  it("does nothing under a finger", async () => {
    await home();
    point(0.6, "touch");
    expect(thumb().dataset.slideShown).toBe("1");
    fireEvent.click(thumb());
    expect(leftAt(PATH)).toBeUndefined();
    expect(openPath).toHaveBeenCalledExactlyOnceWith(PATH, "here");
  });

  it("begins with the slide the deck was left at, or the nearest when that is gone", async () => {
    keepDeckUi(PATH, { panel: null, dock: null, view: "edit", slideId: "gone", slideSelection: [], selection: [], filmstripOpen: true, filmstripWidth: null, filmstripScroll: 0 }, 2);
    await home();
    expect(thumb().dataset.slideShown).toBe("3");
  });

  it("shows a deck where it was left, with its number, for a place of its own", async () => {
    keepDeckUi(PATH, { panel: null, dock: null, view: "edit", slideId: "b", slideSelection: [], selection: [], filmstripOpen: true, filmstripWidth: null, filmstripScroll: 0 }, 1);
    useWorkspace.setState({ client: clientOf(() => deck) });
    render(<DeckPicture info={INFO} width={320} />);
    expect(screen.getByText("2 of 4")).toBeTruthy();
    expect(document.querySelector<HTMLElement>(".sh-left")!.style.height).toBe("180px");
    await waitFor(() => expect(thumb().dataset.slideShown).toBe("2"));
  });
});

describe("the kept pictures", () => {
  it("are made ahead for a card in view, and only the slide that changed is made again", async () => {
    const drawn: string[] = [];
    drawPicturesWith(async (from, index) => {
      drawn.push(from.slides[index]!.id);
      return new Blob([from.slides[index]!.id]);
    });
    let held: Deck = { ...deck, slides: deck.slides.map((slide, i) => ({ ...slide, elements: [], name: `slide ${i}` })) } as Deck;
    await home(() => held);
    await waitFor(() => expect([...drawn].sort()).toEqual(["a", "b", "c", "d"]));
    expect(drawn[0]).toBe("a");
    await waitFor(() => expect(document.querySelector(".sh-shot")).not.toBeNull());

    drawn.length = 0;
    held = { ...held, slides: held.slides.map((slide, i) => (i === 2 ? { ...slide, name: "another" } : { ...slide, notes: slide.notes })) } as Deck;
    act(() => useDecks.setState({ list: [{ ...INFO, modified: 20 }] }));
    await waitFor(() => expect(drawn).toEqual(["c"]));
  });
});

describe("the large view", () => {
  /** What the page's Space does once it is given `leafThrough`. */
  async function openLarge() {
    await home();
    fireEvent.keyDown(grid(), { key: "ArrowRight" });
    let node = (grid() as unknown as Record<string, { return: unknown; memoizedProps?: { keys?: unknown } }>)[Object.keys(grid()).find((name) => name.startsWith("__reactFiber"))!] as { return: never; memoizedProps?: { keys?: unknown } } | undefined;
    while (node && !node.memoizedProps?.keys) node = node.return;
    act(() => leafThrough(PATH, node!.memoizedProps!.keys as never));
    return screen.findByRole("dialog", { name: "Slides of Lamps" });
  }

  it("turns the slides with the arrows and opens the deck at the one shown", async () => {
    const panel = await openLarge();
    expect(document.activeElement).toBe(panel);
    await screen.findByText("Slide 1 of 4");
    fireEvent.keyDown(panel, { key: "ArrowRight" });
    fireEvent.keyDown(panel, { key: "ArrowRight" });
    fireEvent.keyDown(panel, { key: "ArrowLeft" });
    expect(screen.getByText("Slide 2 of 4")).toBeTruthy();
    // The next ones are drawn before they are turned to.
    await waitFor(() => expect(panel.querySelectorAll(".sh-sheet")).toHaveLength(4));
    fireEvent.keyDown(panel, { key: "Enter" });
    expect(leftAt(PATH)).toEqual({ slide: "b", at: 1 });
    expect(openPath).toHaveBeenCalledExactlyOnceWith(PATH, "here");
    expect(useLeaf.getState().path).toBeNull();
  });

  it("goes on Escape and gives the focus back to the list", async () => {
    const panel = await openLarge();
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(grid());
    expect(leftAt(PATH)).toBeUndefined();
  });

  it("presents from the slide shown", async () => {
    const panel = await openLarge();
    await screen.findByText("Slide 1 of 4");
    fireEvent.keyDown(panel, { key: "End" });
    fireEvent.keyDown(panel, { key: "p" });
    expect(show.presentDeckAt).toHaveBeenCalledExactlyOnceWith(PATH, { slide: "d", at: 3 });
  });
});

describe("presenting and rehearsing from a card", () => {
  it("has a key and a button for each", async () => {
    await home();
    grid().focus();
    fireEvent.keyDown(grid(), { key: "ArrowRight" });
    fireEvent.keyDown(grid(), { key: "p" });
    expect(show.presentDeckAt).toHaveBeenCalledExactlyOnceWith(PATH);
    fireEvent.keyDown(grid(), { key: "r" });
    expect(show.rehearseDeck).toHaveBeenCalledExactlyOnceWith(PATH);
    fireEvent.click(document.querySelector('[aria-label="Rehearse"]')!);
    expect(show.rehearseDeck).toHaveBeenCalledTimes(2);
    fireEvent.click(document.querySelector('[aria-label="Export"]')!);
    fireEvent.click(await screen.findByRole("menuitem", { name: "As PDF" }));
    expect(show.exportDeck).toHaveBeenCalledExactlyOnceWith(INFO, "pdf");
    expect(openPath).not.toHaveBeenCalled();
  });

  it("leaves the letters alone with single-letter keys off, with a modifier and in a field", async () => {
    await home();
    grid().focus();
    fireEvent.keyDown(grid(), { key: "ArrowRight" });
    fireEvent.keyDown(grid(), { key: "p", ctrlKey: true });
    fireEvent.keyDown(document.querySelector("input")!, { key: "p" });
    usePrefs.setState({ singleKeys: false });
    fireEvent.keyDown(grid(), { key: "p" });
    expect(show.presentDeckAt).not.toHaveBeenCalled();
  });
});

describe("what waits on a deck", () => {
  const withComments = (...ids: string[]) => ({ ...deck, slides: deck.slides.map((slide, i) => (i === 1 ? { ...slide, comments: ids.map((id) => ({ id, author: "Mia", text: "?", created: "2026-01-01" })) } : slide)) }) as Deck;

  it("is one line, goes to its slide, and stays away until something new comes", async () => {
    let held = withComments("one");
    await home(() => held);
    fireEvent.click(await screen.findByText("1 open comment"));
    expect(leftAt(PATH)).toEqual({ slide: "b", at: 1 });

    fireEvent.click(screen.getByText("Put away"));
    expect(screen.queryByText("1 open comment")).toBeNull();
    const undo = toast.mock.calls.at(-1)![1] as { run(): boolean };
    act(() => void undo.run());
    fireEvent.click(await screen.findByText("Put away"));

    held = withComments("one", "two");
    act(() => useDecks.setState({ list: [{ ...INFO, modified: 20 }] }));
    expect(await screen.findByText("2 open comments")).toBeTruthy();
  });

  it("says a proposal first", async () => {
    await home(() => withComments("one"));
    act(() => useReview.setState({ proposals: [{ id: "p1", target: { path: PATH, title: "Lamps" } } as Proposal] }));
    expect(screen.getByText("1 proposal to look at")).toBeTruthy();
    expect(screen.queryByText("1 open comment")).toBeNull();
  });
});
