// The Slides view: a way to start a presentation at once, search and sort, and the decks newest first.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { loadSlides } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { DeckInfo, NoteMeta, VaultClient } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { SlidesHome } from "./SlidesHome";
import { useDecks } from "./store";

beforeAll(async () => {
  await loadSlides(await readFile(join(import.meta.dirname, "../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm")));
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 160 });
});

const deck = (title: string, modified: number, project: string | null = null): DeckInfo => ({ path: `library/${title.toLowerCase().replace(/\s+/g, "-")}.deck`, title, project, slides: 4, modified, size: 100, problem: null });
const DECKS = [deck("Tool use", 300), deck("Q3 review", 500, "trip"), deck("Alpha talk", 100), deck("Lecture", 400)];
const NOTES = [{ path: "projects/trip/trip.md", title: "Japan trip", kind: "project", project: "trip" } as unknown as NoteMeta];

function fakeVault(list: DeckInfo[] = DECKS) {
  return {
    decks: vi.fn(async () => list),
    createDeck: vi.fn(async () => "library/untitled-presentation.deck"),
    deck: vi.fn(async () => {
      throw new Error("no preview in a test");
    }),
  } as unknown as VaultClient;
}

beforeEach(() => {
  localStorage.clear();
  useDecks.setState({ list: [], loaded: false, creating: false, draftProject: null });
});
afterEach(() => {
  cleanup();
  useWorkspace.setState({ client: null });
});

const cards = () => [...document.querySelectorAll<HTMLElement>(".sh-decks [data-row]")];
/** The titles of the deck cards, in the order they are drawn. */
const order = () => cards().map((card) => card.querySelector(".sh-title")!.textContent);
const card = (title: string) => cards().find((each) => each.querySelector(".sh-title")!.textContent === title)!;
const choose = (name: string) => {
  fireEvent.click(screen.getByRole("button", { name: "New deck" }));
  fireEvent.click(within(screen.getByRole("menu", { name: "New deck" })).getByRole("menuitem", { name: new RegExp(`^${name}`) }));
};

async function open(list: DeckInfo[] = DECKS) {
  const client = fakeVault(list);
  const openPath = vi.fn();
  useWorkspace.setState({ client, openPath, notes: NOTES });
  render(<SlidesHome />);
  if (list.length > 0) await waitFor(() => expect(cards()).toHaveLength(list.length));
  return { client, openPath };
}

describe("starting a presentation", () => {
  it("has one button with every way to start, and no row of them", async () => {
    await open();
    expect(screen.queryByRole("region", { name: "Start a new presentation" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "New deck" }));
    const ways = within(screen.getByRole("menu", { name: "New deck" })).getAllByRole("menuitem").map((item) => item.textContent);
    expect(ways).toEqual(["Blank deck", "From a design…C", "From a page…", "Write a talk", "From an outline", "Import PowerPoint…"]);
  });

  it("makes a blank presentation, called Untitled, in one press, and opens it", async () => {
    const { client, openPath } = await open();
    choose("Blank deck");
    await waitFor(() => expect(openPath).toHaveBeenCalledWith("library/untitled-presentation.deck", "here"));
    const [title, project, text] = (client.createDeck as ReturnType<typeof vi.fn>).mock.calls[0]! as [string, string | null, string];
    expect(title).toBe("Untitled presentation");
    expect(project).toBeNull();
    const made = JSON.parse(text) as { slides: { elements: { placeholder?: string }[] }[]; theme: { name: string }; size: { w: number; h: number } };
    expect(made.slides).toHaveLength(1);
    expect(made.size).toEqual({ w: 960, h: 540 });
    // The name is not put on the slide as words: its title is empty and says what to do.
    expect(made.slides[0]?.elements.some((element) => element.placeholder === "title")).toBe(true);
    expect(JSON.stringify(made.slides)).not.toContain("Untitled");
  });

  it("tells the person when the vault refuses, and opens nothing", async () => {
    const { client, openPath } = await open();
    (client.createDeck as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("The vault is read only"));
    const toast = vi.fn();
    useWorkspace.setState({ toast });
    choose("Blank deck");
    await waitFor(() => expect(toast).toHaveBeenCalledWith("The vault is read only", "failed"));
    expect(openPath).not.toHaveBeenCalled();
    // Asking again works.
    choose("Blank deck");
    await waitFor(() => expect(openPath).toHaveBeenCalledWith("library/untitled-presentation.deck", "here"));
  });

  it("opens the window with the designs, over the decks, and closes it again", async () => {
    await open();
    choose("From a design…");
    expect(useDecks.getState().creating).toBe(true);
    const dialog = screen.getByRole("dialog", { name: "New deck" });
    expect(within(dialog).getByRole("form", { name: "New deck" })).toBeTruthy();
    expect(order()).toHaveLength(4);
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(useDecks.getState().creating).toBe(false);
    expect(screen.queryByRole("dialog", { name: "New deck" })).toBeNull();
  });

  it("with no decks yet says so in one line with one button, and no tools for a list", async () => {
    await open([]);
    await waitFor(() => expect(screen.getByText("No decks yet")).toBeTruthy());
    expect(screen.queryByRole("group", { name: "Sort decks by" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Find a deck" })).toBeNull();
    fireEvent.click(within(screen.getByText("No decks yet").closest<HTMLElement>(".ui-state")!).getByRole("button", { name: /^New deck/ }));
    expect(screen.getByRole("dialog", { name: "New deck" })).toBeTruthy();
  });

  it("says why the decks could not be read, and reads them again when asked", async () => {
    const client = fakeVault();
    (client.decks as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("The disk is gone"));
    useWorkspace.setState({ client, openPath: vi.fn(), notes: NOTES });
    render(<SlidesHome />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("The disk is gone"));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(order()).toHaveLength(4));
  });
});

describe("the decks", () => {
  it("are newest first, and say how many slides and how long ago, and which project", async () => {
    await open();
    expect(order()).toEqual(["Q3 review", "Lecture", "Tool use", "Alpha talk"]);
    expect(card("Q3 review").textContent).toContain("4 slides");
    expect(card("Q3 review").textContent).toContain("Japan trip");
    expect(card("Q3 review").textContent).toMatch(/ago|\d{4}/);
  });

  it("are found by the words of their name, or their project, and say so when there is none", async () => {
    await open();
    const box = screen.getByRole("combobox", { name: "Find a deck" });
    fireEvent.change(box, { target: { value: "lec" } });
    expect(order()).toEqual(["Lecture"]);
    fireEvent.change(box, { target: { value: "japan" } });
    expect(order()).toEqual(["Q3 review"]);
    fireEvent.change(box, { target: { value: "zebra" } });
    expect(screen.getByText(/No deck is called “zebra”/)).toBeTruthy();
  });

  it("are sorted by name when asked, and the choice is kept for next time", async () => {
    await open();
    fireEvent.click(within(screen.getByRole("group", { name: "Sort decks by" })).getByRole("button", { name: "Name" }));
    expect(order()).toEqual(["Alpha talk", "Lecture", "Q3 review", "Tool use"]);
    expect(localStorage.getItem("kasten.slides.sort")).toBe("name");
    cleanup();
    await open();
    expect(order()).toEqual(["Alpha talk", "Lecture", "Q3 review", "Tool use"]);
    expect(within(screen.getByRole("group", { name: "Sort decks by" })).getByRole("button", { name: "Name" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("are narrowed to a project from the filters, which say how many that leaves and the way back to all", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Filter the decks" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Project" }));
    fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Not in a project" }));
    await waitFor(() => expect(order()).toEqual(["Lecture", "Tool use", "Alpha talk"]));
    expect(screen.getByRole("status").textContent).toBe("3 of 4");
    fireEvent.click(screen.getByRole("button", { name: "show all" }));
    await waitFor(() => expect(order()).toHaveLength(4));
  });

  it("leave the kept slides to a section of their own, under the decks", async () => {
    await open();
    act(() => useDecks.setState(({ list }) => ({ list: [...list, { ...list[0]!, path: "library/kept-slides.deck", title: "Kept slides", kept: true }] })));
    expect(order()).toHaveLength(4);
    expect(screen.getByRole("region", { name: "Kept slides" })).toBeTruthy();
  });

  it("stand still while the pointer is among them, and take the new order when it leaves", async () => {
    await open();
    const before = order();
    const section = document.querySelector(".sh-decks")!.parentElement!;
    act(() => void section.dispatchEvent(new Event("pointerenter")));
    const list = useDecks.getState().list;
    const oldest = list.find((each) => each.title === before.at(-1))!;
    act(() => useDecks.setState({ list: list.map((each) => (each === oldest ? { ...each, modified: Date.now() + 1e6 } : each)) }));
    expect(order()).toEqual(before);
    act(() => void section.dispatchEvent(new Event("pointerleave")));
    expect(order()[0]).toBe(oldest.title);
  });

  it("read an order that grouped by project, from an older window, as the newest first", async () => {
    localStorage.setItem("kasten.slides.sort", "project");
    await open();
    expect(order()).toEqual(["Q3 review", "Lecture", "Tool use", "Alpha talk"]);
    expect(within(screen.getByRole("group", { name: "Sort decks by" })).queryByRole("button", { name: "Project" })).toBeNull();
  });
});
