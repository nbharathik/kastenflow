// The Slides home as a page: its parts, grid or list, the keys, the menu on a card, several at once, and that only what is in view is drawn.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { DeckEngine, loadSlides } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { DeckInfo, NoteMeta, VaultClient } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { resetPreviews } from "./previews";
import { SlidesHome } from "./SlidesHome";
import { useDecks } from "./store";
import { type DeckFacts, useTalkFacts } from "./talk-day/facts";

let text = "";

beforeAll(async () => {
  await loadSlides(await readFile(join(import.meta.dirname, "../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm")));
  const engine = DeckEngine.create("Sample", "Light", 1, { size: { w: 960, h: 540 }, examples: true });
  text = engine.save();
  engine.dispose();
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 160 });
});

const deck = (title: string, modified: number, project: string | null = null): DeckInfo => ({ path: `library/${title.toLowerCase().replace(/\s+/g, "-")}.deck`, title, project, slides: 4, modified, size: 100, problem: null });
const DECKS = [deck("Tool use", 300), deck("Q3 review", 500, "trip"), deck("Alpha talk", 100), deck("Lecture", 400)];
const NOTES = [{ path: "projects/trip/trip.md", title: "Japan trip", kind: "project", project: "trip" } as unknown as NoteMeta];

function fakeVault(list: DeckInfo[]) {
  return {
    decks: vi.fn(async () => list),
    createDeck: vi.fn(async () => "library/copy.deck"),
    saveDeck: vi.fn(async () => ({ status: "written" })),
    deck: vi.fn(async (path: string) => ({ path, text, hash: "h1", modified: 1 })),
  } as unknown as VaultClient & Record<"decks" | "createDeck" | "saveDeck" | "deck", ReturnType<typeof vi.fn>>;
}

const openPath = vi.fn();
const trash = vi.fn();
const toast = vi.fn();

async function open(list: DeckInfo[] = DECKS, label?: string) {
  const client = Object.assign(fakeVault(list), label ? { label } : {});
  useWorkspace.setState({ client, openPath, trash, toast, notes: NOTES, recent: [] });
  render(<SlidesHome />);
  // By attribute, not by role: many cards make the accessible-name search slow.
  if (list.length > 0) await waitFor(() => expect(document.querySelectorAll("[data-row]").length).toBeGreaterThan(0));
  return client;
}

beforeEach(() => {
  localStorage.clear();
  resetPreviews();
  openPath.mockReset();
  trash.mockReset();
  toast.mockReset();
  useDecks.setState({ list: [], loaded: false, creating: false, draftProject: null });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  useWorkspace.setState({ client: null });
});

const cards = () => [...document.querySelectorAll<HTMLElement>(".sh-decks [data-row]")];
const card = (title: string) => cards().find((each) => each.dataset.row === deck(title, 0).path)!;
const grid = () => screen.getByRole("grid", { name: "Decks" });
const press = (key: string, more: KeyboardEventInit = {}) => fireEvent.keyDown(grid(), { key, ...more });
/** The title of the deck the keys are on. */
const current = () => document.querySelector("[data-current]")?.querySelector(".sh-title, .ui-row-title")?.textContent;
const picked = () => cards().filter((each) => each.getAttribute("aria-selected") === "true").map((each) => each.dataset.row);
const choose = (name: string) => {
  fireEvent.click(screen.getByRole("button", { name: "New deck" }));
  fireEvent.click(within(screen.getByRole("menu", { name: "New deck" })).getByRole("menuitem", { name: new RegExp(`^${name}`) }));
};

describe("the view", () => {
  it("has its name, one button to start, the tools, and every deck once", async () => {
    await open();
    expect(screen.getByRole("heading", { level: 1, name: "Slides" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "New deck" })).toHaveLength(1);
    expect(screen.getByRole("combobox", { name: "Find a deck" })).toBeTruthy();
    expect(screen.queryByText("Continue")).toBeNull();
    expect(cards().map((each) => each.dataset.row)).toEqual(["Q3 review", "Lecture", "Tool use", "Alpha talk"].map((title) => deck(title, 0).path));
  });

  it("chooses a page for a deck in the window, and starts nothing until one is chosen", async () => {
    const note = { path: "library/plan.md", id: "n1", title: "Launch plan", kind: "page", project: null, modified: 5, tags: [] } as unknown as NoteMeta;
    await open();
    act(() => useWorkspace.setState({ notes: [...NOTES, note] }));
    choose("From a page…");
    const dialog = screen.getByRole("dialog", { name: "New deck" });
    const pages = within(dialog).getByRole("listbox", { name: "Pages" });
    expect(within(pages).getByRole("option", { name: /Launch plan/ })).toBeTruthy();
    // The page of a project is one as well.
    expect(within(pages).getByRole("option", { name: /Japan trip/ })).toBeTruthy();
    expect(openPath).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    // The next one starts with the designs again.
    choose("From a design…");
    expect(screen.queryByRole("listbox", { name: "Pages" })).toBeNull();
  });

  it("makes a deck that opens on its outline", async () => {
    const client = await open();
    choose("From an outline");
    await waitFor(() => expect(openPath).toHaveBeenCalledWith("library/copy.deck", "here"));
    expect(client.createDeck).toHaveBeenCalledTimes(1);
    const { deckUi } = await import("./deck-ui");
    expect(deckUi("library/copy.deck")?.view).toBe("outline");
  });
});

describe("grid or list", () => {
  it("is a grid first, becomes a list on a click, and is a list again next time", async () => {
    await open();
    expect(grid().getAttribute("data-view")).toBe("grid");
    fireEvent.click(within(screen.getByRole("group", { name: "Show decks as" })).getByRole("button", { name: "List" }));
    expect(grid().getAttribute("data-view")).toBe("list");
    expect(localStorage.getItem("kasten.slides.view")).toBe("list");
    cleanup();
    await open();
    expect(grid().getAttribute("data-view")).toBe("list");
    expect(within(screen.getByRole("group", { name: "Show decks as" })).getByRole("button", { name: "List" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("works when the window will not keep the choice", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    await open();
    fireEvent.click(within(screen.getByRole("group", { name: "Show decks as" })).getByRole("button", { name: "List" }));
    expect(grid().getAttribute("data-view")).toBe("list");
  });
});

describe("the keys", () => {
  it("move among the cards, to the ends with Home and End, with one stop in the Tab order", async () => {
    await open();
    expect(grid().tabIndex).toBe(0);
    press("ArrowRight");
    expect(current()).toBe("Q3 review");
    press("ArrowRight");
    expect(current()).toBe("Lecture");
    press("ArrowLeft");
    expect(current()).toBe("Q3 review");
    press("End");
    expect(current()).toBe("Alpha talk");
    press("Home");
    expect(current()).toBe("Q3 review");
    expect(grid().getAttribute("aria-activedescendant")).toBe(card("Q3 review").id);
  });

  it("move down a row in a list", async () => {
    await open();
    fireEvent.click(within(screen.getByRole("group", { name: "Show decks as" })).getByRole("button", { name: "List" }));
    press("ArrowDown");
    press("ArrowDown");
    expect(current()).toBe("Lecture");
    press("ArrowUp");
    expect(current()).toBe("Q3 review");
  });

  it("open the deck on Enter, show it large on Space, and go to the search field on /", async () => {
    await open();
    press("ArrowDown");
    press("ArrowDown");
    press("Enter");
    expect(openPath).toHaveBeenCalledWith("library/lecture.deck", "here");
    openPath.mockClear();
    press(" ");
    const large = await screen.findByRole("dialog", { name: /Lecture/ });
    expect(openPath).not.toHaveBeenCalled();
    fireEvent.keyDown(large, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: /Lecture/ })).toBeNull();
    press("/");
    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Find a deck" }));
  });

  it("open the first one found with Enter in the search field", async () => {
    await open();
    const field = screen.getByRole("combobox", { name: "Find a deck" });
    fireEvent.change(field, { target: { value: "tool" } });
    fireEvent.keyDown(field, { key: "ArrowDown" });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(openPath).toHaveBeenCalledWith("library/tool-use.deck", "here");
  });

  it("pick decks with X and Shift and the arrows, and let go with Escape", async () => {
    await open();
    press("ArrowDown");
    press("x");
    press("ArrowDown", { shiftKey: true });
    expect(picked()).toHaveLength(2);
    expect(screen.getByRole("toolbar", { name: "Picked decks" }).textContent).toContain("2 picked");
    press("Escape");
    expect(picked()).toEqual([]);
    press("a", { ctrlKey: true });
    expect(picked()).toHaveLength(4);
  });

  it("trash the deck on Delete, and start one on C", async () => {
    await open();
    press("ArrowDown");
    press("Delete");
    expect(trash).toHaveBeenCalledWith("library/q3-review.deck");
    press("c");
    expect(screen.getByRole("dialog", { name: "New deck" })).toBeTruthy();
  });

  it("start a deck on Ctrl+N, before the app makes a page", async () => {
    await open();
    const taken = fireEvent.keyDown(screen.getByRole("combobox", { name: "Find a deck" }), { key: "n", ctrlKey: true });
    expect(taken).toBe(false);
    expect(useDecks.getState().creating).toBe(true);
    expect(screen.getByRole("form", { name: "New deck" })).toBeTruthy();
  });
});

describe("the menu on a deck", () => {
  const menuOf = async (title: string) => {
    fireEvent.contextMenu(card(title));
    return screen.findByRole("menu", { name: `More for ${title}` });
  };

  it("opens on a right-click with all that can be done with it", async () => {
    await open();
    const menu = await menuOf("Lecture");
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent?.replace(/(?:Enter|Ctrl\+click|P|R|X|Del)$/, ""))).toEqual(["Open", "Open beside", "Open in", "Start deck notes", "Select", "Present", "Rehearse", "Export", "Add to Favourites", "Rename", "Duplicate", "Set the day of the talk…", "Publish to the web…", "Hide from AI", "Move to project", "Move to Trash"]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: /^Open Enter|^Open$|^OpenEnter/ }));
    expect(openPath).toHaveBeenCalledWith("library/lecture.deck", "here");
  });

  it("moves the deck to the Trash, nothing more", async () => {
    await open();
    fireEvent.click(within(await menuOf("Lecture")).getByRole("menuitem", { name: /^Move to Trash/ }));
    expect(trash).toHaveBeenCalledWith("library/lecture.deck");
  });

  it("renames the deck in place, saved through the vault", async () => {
    const client = await open();
    fireEvent.click(within(await menuOf("Lecture")).getByRole("menuitem", { name: "Rename" }));
    const box = screen.getByRole("textbox", { name: "Name of Lecture" });
    fireEvent.change(box, { target: { value: "Keynote" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(client.saveDeck).toHaveBeenCalledTimes(1));
    expect((client.saveDeck.mock.calls[0] as string[])[1]).toContain("Keynote");
  });

  it("keeps a copy, in the same project, and says so", async () => {
    const client = await open();
    fireEvent.click(within(await menuOf("Q3 review")).getByRole("menuitem", { name: "Duplicate" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Made “Q3 review copy”", expect.objectContaining({ label: "Undo" })));
    const [title, project, , from] = client.createDeck.mock.calls[0] as [string, string | null, string, string];
    expect(title).toBe("Q3 review copy");
    expect(project).toBe("trip");
    // The scripts saved beside the deck are copied beside the copy: the call names the deck it is a copy of.
    expect(from).toMatch(/q3-review\.deck$/);
  });
});

/** An IntersectionObserver the test drives: nothing is near the window until it says so. */
function stubWindow() {
  const watching: { target: Element; tell(near: boolean): void }[] = [];
  class Watcher {
    private readonly listener: IntersectionObserverCallback;
    constructor(listener: IntersectionObserverCallback) {
      this.listener = listener;
    }
    observe(target: Element) {
      watching.push({ target, tell: (near) => this.listener([{ isIntersecting: near, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver) });
    }
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  vi.stubGlobal("IntersectionObserver", Watcher);
  return watching;
}

describe("a long list", () => {
  const MANY = Array.from({ length: 3000 }, (_, i) => deck(`Deck ${String(i).padStart(4, "0")}`, 10_000 - i));
  const drawn = () => document.querySelectorAll('[data-thumb="drawn"]').length;

  it("draws the cards in view only, reads a deck when its card comes near, and still reaches the last one", async () => {
    const watching = stubWindow();
    // The days of the talks are known from before: only cards read decks here.
    const known = new Map(MANY.map(({ path, modified }) => [path, { id: path, talk: null, modified } as unknown as DeckFacts]));
    useTalkFacts.setState({ vault: "many", facts: known });
    const client = await open(MANY, "many");
    expect(cards().length).toBeLessThan(100);
    expect(client.deck).not.toHaveBeenCalled();
    expect(drawn()).toBe(0);

    const near = watching.filter((w) => grid().contains(w.target)).slice(0, 8);
    expect(near).toHaveLength(8);
    act(() => near.forEach((w) => w.tell(true)));
    await waitFor(() => expect(client.deck).toHaveBeenCalledTimes(8));
    expect(drawn()).toBe(8);
    expect(new Set(client.deck.mock.calls.map((call) => call[0] as string)).size).toBe(8);

    // Scrolled past: the picture goes, the deck stays kept and is not read again on the way back.
    act(() => near.forEach((w) => w.tell(false)));
    expect(drawn()).toBe(0);
    act(() => near.forEach((w) => w.tell(true)));
    expect(client.deck).toHaveBeenCalledTimes(8);

    press("End");
    expect(current()).toBe("Deck 2999");
    expect(cards().length).toBeLessThan(100);
  }, 30_000);
});
