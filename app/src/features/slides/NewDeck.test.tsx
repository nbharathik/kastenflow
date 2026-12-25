// "New deck" in the Slides view: the designs as live pictures, the shape of the slides, and example slides.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { DeckEngine, UNTITLED, loadSlides, themeCards } from "@kasten-slides/wasm";
import type { Deck } from "@kasten-slides/wasm";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { VaultClient } from "../../lib/vault/types";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { NewDeck } from "./NewDeck";
import { useDecks } from "./store";

beforeAll(async () => {
  await loadSlides(await readFile(join(import.meta.dirname, "../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm")));
  // A thumbnail is drawn at the width of its box, which a test page has no layout to give.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 210 });
});

/** Thumbnails are drawn as they come into view: here everything is in view at once. */
class AllInView {
  constructor(private readonly report: IntersectionObserverCallback) {}
  observe(target: Element) {
    this.report([{ isIntersecting: true, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", AllInView);
  useDecks.setState({ creating: true, draftProject: null, templates: [] });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useWorkspace.setState({ client: null });
});

function fakeVault() {
  return {
    createDeck: vi.fn(async () => "library/talk.deck"),
    decks: vi.fn(async () => []),
  } as unknown as VaultClient;
}

const onClose = vi.fn();
/** The window as the Slides home opens it, with the lists read. */
function show() {
  void useDecks.getState().load();
  render(<NewDeck onClose={onClose} />);
}
const now = () => themeCards().filter((card) => !card.earlier).map((card) => `${card.name} template`);

const layoutsOf = (deck: Pick<Deck, "slides"> | { slides: { layout: string }[] }) => deck.slides.map((slide) => slide.layout);
/** The layouts of the example slides the engine gives a design. */
function examplesOf(design: string) {
  const engine = DeckEngine.create("Examples", design, 1, { examples: true });
  const layouts = layoutsOf(engine.deck);
  engine.dispose();
  return layouts;
}
const templates = () => within(screen.getByRole("radiogroup", { name: "Template" })).getAllByRole("radio");
const shape = () => screen.getByRole("combobox", { name: "Slide shape" }) as HTMLSelectElement;

/** The deck the form handed to the vault. */
const made = (client: VaultClient) => JSON.parse((client.createDeck as ReturnType<typeof vi.fn>).mock.calls[0]![2] as string) as { size: { w: number; h: number }; theme: { name: string }; slides: { layout: string }[] };

describe("the template gallery", () => {
  it("has a card for every design, each drawn with a title slide and two example slides", async () => {
    useWorkspace.setState({ client: fakeVault(), notes: [] });
    show();
    await waitFor(() => expect(templates()).toHaveLength(now().length));
    expect(templates().map((card) => card.getAttribute("aria-label"))).toEqual(now());
    await waitFor(() => expect(templates().every((card) => card.querySelectorAll(".ks-slide").length === 3)).toBe(true));
    expect(templates()[0]?.getAttribute("aria-checked")).toBe("true");
  });

  it("goes from design to design with the arrows, and Enter on the picked one makes the deck", async () => {
    const client = fakeVault();
    const openPath = vi.fn();
    useWorkspace.setState({ client, openPath, notes: [] });
    show();
    await waitFor(() => expect(templates()).toHaveLength(now().length));
    const [first, second] = templates();
    expect(templates().filter((card) => card.tabIndex === 0)).toEqual([first]);
    fireEvent.keyDown(first!, { key: "ArrowRight" });
    expect(document.activeElement).toBe(second);
    expect(second!.getAttribute("aria-checked")).toBe("true");
    fireEvent.keyDown(second!, { key: "Enter" });
    await waitFor(() => expect(openPath).toHaveBeenCalledWith("library/talk.deck"));
    expect(`${made(client).theme.name} template`).toBe(second!.getAttribute("aria-label"));
  });

  it("keeps the earlier designs behind a button", async () => {
    useWorkspace.setState({ client: fakeVault(), notes: [] });
    show();
    await waitFor(() => expect(templates()).toHaveLength(now().length));
    expect(screen.queryByRole("radio", { name: "Pitch template" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show earlier designs" }));
    expect(["Serif", "Pitch", "Dark Studio"].every((name) => screen.queryByRole("radio", { name: `${name} template` }) !== null)).toBe(true);
  });

  it("picks one at a time", async () => {
    useWorkspace.setState({ client: fakeVault(), notes: [] });
    show();
    await waitFor(() => expect(templates()).toHaveLength(now().length));
    fireEvent.click(screen.getByRole("radio", { name: "Bold template" }));
    expect(screen.getByRole("radio", { name: "Bold template" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "Light template" }).getAttribute("aria-checked")).toBe("false");
  });
});

/** A vault that keeps a template of its own: the look of a Pitch deck with a layout added, at 4:3. */
async function vaultWithTemplate() {
  const vault = new MemoryVault({});
  const engine = DeckEngine.create("Source", "Pitch", 3, { size: { w: 960, h: 720 }, examples: true });
  engine.apply("save_layout", { slide: engine.deck.slides[0]!.id, label: "Side stripe", roles: {}, useForSlide: false });
  const path = await vault.createDeckTemplate("Pitch look", engine.templateText("Pitch look", true, 4));
  engine.dispose();
  return { vault, path };
}

describe("my templates", () => {
  it("says how to make one while there are none, and the built-in ones are all still there", async () => {
    useWorkspace.setState({ client: fakeVault(), notes: [] });
    show();
    expect(within(screen.getByRole("region", { name: "My templates" })).getByText(/choose File, Save as template/)).toBeTruthy();
    await waitFor(() => expect(templates()).toHaveLength(now().length));
  });

  it("lists the templates of the vault with their own layouts drawn, and makes a deck of the one picked in its shape", async () => {
    const { vault, path } = await vaultWithTemplate();
    const openPath = vi.fn();
    useWorkspace.setState({ client: vault as unknown as VaultClient, openPath, notes: [] });
    show();
    const mine = await screen.findByRole("radiogroup", { name: "My templates" });
    const card = within(mine).getByRole("radio", { name: "Pitch look template" });
    expect(templates(), "the built-in ones stay apart").toHaveLength(now().length);
    await waitFor(() => expect(card.querySelectorAll(".ks-slide").length).toBeGreaterThan(1));
    fireEvent.click(card);
    expect(card.getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByRole("combobox", { name: "Slide shape" }), "the shape is the template's").toBeNull();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Quarterly review" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(openPath).toHaveBeenCalled());
    const [made] = (await vault.decks()).filter((deck) => deck.title === "Quarterly review");
    const deck = DeckEngine.open((await vault.deck(made!.path)).text).deck;
    expect(deck.size).toEqual({ w: 960, h: 720 });
    expect(deck.theme.layouts.some((layout) => layout.name === "side-stripe")).toBe(true);
    expect(layoutsOf(deck)).toEqual(examplesOf("Pitch"));
    expect((await vault.deckTemplates()).map((t) => t.path), "the template itself is untouched").toEqual([path]);
  });

  it("starts from its slides, or from one title slide when the example slides are turned off", async () => {
    const { vault } = await vaultWithTemplate();
    useWorkspace.setState({ client: vault as unknown as VaultClient, openPath: vi.fn(), notes: [] });
    show();
    fireEvent.click(await screen.findByRole("radio", { name: "Pitch look template" }));
    fireEvent.click(screen.getByLabelText("Include example slides"));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Short" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(async () => expect((await vault.decks()).some((deck) => deck.title === "Short")).toBe(true));
    const [made] = (await vault.decks()).filter((deck) => deck.title === "Short");
    expect(made?.slides).toBe(1);
  });

  it("renames, copies and trashes a template from its card", async () => {
    const { vault, path } = await vaultWithTemplate();
    useWorkspace.setState({ client: vault as unknown as VaultClient, openPath: vi.fn(), notes: [] });
    show();
    const actions = await screen.findByRole("group", { name: "Actions for Pitch look" });
    fireEvent.click(within(actions).getByRole("button", { name: "Rename" }));
    const name = screen.getByLabelText("Name of Pitch look");
    fireEvent.change(name, { target: { value: "Pitch, mine" } });
    fireEvent.keyDown(name, { key: "Enter" });
    await waitFor(async () => expect((await vault.deckTemplates())[0]?.title).toBe("Pitch, mine"));
    await screen.findByRole("radio", { name: "Pitch, mine template" });

    fireEvent.click(within(screen.getByRole("group", { name: "Actions for Pitch, mine" })).getByRole("button", { name: "Duplicate" }));
    await waitFor(async () => expect(await vault.deckTemplates()).toHaveLength(2));
    expect((await vault.deckTemplates()).map((t) => t.title).sort()).toEqual(["Pitch, mine", "Pitch, mine copy"]);

    fireEvent.click(within(screen.getByRole("group", { name: "Actions for Pitch, mine" })).getByRole("button", { name: "Trash" }));
    await waitFor(async () => expect((await vault.deckTemplates()).map((t) => t.path)).not.toContain(path));
    expect((await vault.listTrash()).some((item) => item.original === path)).toBe(true);
  });
});

describe("making a deck", () => {
  it("needs no name: the deck is an untitled one whose empty first title will name it", async () => {
    const client = fakeVault();
    useWorkspace.setState({ client, openPath: vi.fn(), notes: [] });
    show();
    fireEvent.click(screen.getByLabelText("Include example slides"));
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(client.createDeck).toHaveBeenCalled());
    const [title, , text] = (client.createDeck as ReturnType<typeof vi.fn>).mock.calls[0] as [string, null, string];
    expect(title).toBe("Untitled presentation");
    expect(JSON.stringify((JSON.parse(text) as { slides: unknown[] }).slides)).not.toContain("Untitled");
  });

  it("makes one deck for two quick presses, and says why when it cannot", async () => {
    const client = fakeVault();
    (client.createDeck as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("The vault is read only"));
    onClose.mockClear();
    useWorkspace.setState({ client, openPath: vi.fn(), notes: [] });
    show();
    const form = screen.getByRole("form", { name: "New deck" });
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("The vault is read only"));
    expect(client.createDeck).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("makes a deck of the template, the shape and the example slides chosen, and opens it", async () => {
    const client = fakeVault();
    const openPath = vi.fn();
    useWorkspace.setState({ client, openPath, notes: [] });
    show();
    await waitFor(() => expect(templates()).toHaveLength(now().length));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Quarterly review" } });
    fireEvent.click(screen.getByRole("radio", { name: "Academic template" }));
    expect([...shape().options].map((each) => each.value)).toEqual(["16:9", "16:10", "4:3", "1:1"]);
    fireEvent.change(shape(), { target: { value: "4:3" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(openPath).toHaveBeenCalledWith("library/talk.deck"));
    const deck = made(client);
    expect(deck.theme.name).toBe("Academic");
    expect(deck.size).toEqual({ w: 960, h: 720 });
    expect(layoutsOf(deck)).toEqual(examplesOf("Academic"));
    expect(deck.slides.length).toBeGreaterThan(5);
  });

  it("makes a deck of a title slide alone when the example slides are turned off", async () => {
    const client = fakeVault();
    useWorkspace.setState({ client, openPath: vi.fn(), notes: [] });
    show();
    expect((screen.getByLabelText("Include example slides") as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByLabelText("Include example slides"));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Plain" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(client.createDeck).toHaveBeenCalled());
    const deck = made(client);
    expect(deck.slides).toHaveLength(1);
    expect(deck.size).toEqual({ w: 960, h: 540 });
  });

  it("is the deck a plain DeckEngine makes at that size, so the vault gets what the editor reads", async () => {
    const client = fakeVault();
    useWorkspace.setState({ client, openPath: vi.fn(), notes: [] });
    show();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Square" } });
    fireEvent.change(shape(), { target: { value: "1:1" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(client.createDeck).toHaveBeenCalled());
    const text = (client.createDeck as ReturnType<typeof vi.fn>).mock.calls[0]![2] as string;
    const again = DeckEngine.open(text);
    expect(again.save()).toBe(text);
    expect(again.deck.size).toMatchObject({ w: 720, h: 720 });
  });
});

describe("what the deck is for", () => {
  const purposes = () => within(screen.getByRole("radiogroup", { name: "What is it for?" })).getAllByRole("radio");
  const hintsOf = (deck: DeckEngine["deck"]) => deck.slides.flatMap((slide) => slide.elements.map((element) => element.hint));
  const wordsOf = (deck: DeckEngine["deck"]) => deck.slides.flatMap((slide) => slide.elements.flatMap((element) => (element.type === "text" ? element.text.paragraphs.flatMap((p) => p.runs.map((run) => run.t)) : []))).filter(Boolean);

  it("starts at Blank, and the arrows pick the next with one stop for Tab", async () => {
    useWorkspace.setState({ client: fakeVault(), notes: [] });
    show();
    await waitFor(() => expect(purposes().map((choice) => choice.textContent)).toEqual(["Blank", "Weekly update", "Lecture", "Paper talk", "Project review", "Pitch", "Thesis defence"]));
    expect(purposes()[0]?.getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByRole("list", { name: "Slides it starts with" })).toBeNull();
    fireEvent.keyDown(purposes()[0]!, { key: "ArrowRight" });
    expect(purposes()[1]?.getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(purposes()[1]);
    expect(purposes().filter((choice) => choice.tabIndex === 0)).toEqual([purposes()[1]]);
  });

  it("makes a deck in two presses, its slides empty and each slot saying what goes there", async () => {
    const client = fakeVault();
    useWorkspace.setState({ client, openPath: vi.fn(), notes: [] });
    show();
    fireEvent.click(await screen.findByRole("radio", { name: "Weekly update" }));
    const strip = await screen.findByRole("list", { name: "Slides it starts with" });
    expect(within(strip).getAllByRole("listitem")).toHaveLength(7);
    expect(strip.textContent).toContain("What changed since last week");
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(client.createDeck).toHaveBeenCalled());
    const [title, , text] = (client.createDeck as ReturnType<typeof vi.fn>).mock.calls[0] as [string, string | null, string];
    expect(title).toBe(UNTITLED);
    const { deck } = DeckEngine.open(text);
    expect(deck.slides).toHaveLength(7);
    expect(wordsOf(deck)).toEqual([]);
    expect(hintsOf(deck).every(Boolean)).toBe(true);
    expect(hintsOf(deck)).toContain("What changed since last week");
  });

  it("makes a deck for a purpose in a template of the person's own", async () => {
    const { vault } = await vaultWithTemplate();
    const openPath = vi.fn();
    useWorkspace.setState({ client: vault as unknown as VaultClient, openPath, notes: [] });
    show();
    fireEvent.click(await screen.findByRole("radio", { name: "Pitch look template" }));
    fireEvent.click(await screen.findByRole("radio", { name: "Paper talk" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Reading group" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(openPath).toHaveBeenCalled());
    const [made] = (await vault.decks()).filter((deck) => deck.title === "Reading group");
    const { deck } = DeckEngine.open((await vault.deck(made!.path)).text);
    expect(deck.size).toEqual({ w: 960, h: 720 });
    expect(deck.theme.layouts.some((layout) => layout.name === "side-stripe")).toBe(true);
    expect(deck.slides).toHaveLength(8);
    expect(wordsOf(deck)).toEqual(["Reading group"]);
    expect(hintsOf(deck).every(Boolean)).toBe(true);
  });
});

describe("a project that chose a look for its decks", () => {
  const kit = () => {
    const engine = DeckEngine.create("Ours", "Classic");
    const { theme, size } = engine.deck;
    engine.dispose();
    return JSON.stringify({ format: "kasten-brand", formatVersion: 1, name: "Talks", colors: {}, look: { theme, size } });
  };
  const vaultWithLook = () => {
    const text = kit();
    return Object.assign(fakeVault(), { brandKit: vi.fn(async (project: string | null) => ({ path: "x", project, text, hash: "h", modified: 1 })) });
  };

  it("is what a new deck of the project starts with", async () => {
    const client = vaultWithLook();
    useWorkspace.setState({ client, notes: [] });
    useDecks.setState({ draftProject: "Talks" });
    show();
    const box = (await screen.findByRole("checkbox", { name: "Start with the look of “Talks”" })) as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Quarterly review" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(client.createDeck).toHaveBeenCalled());
    expect(made(client).theme.name).toBe("Classic");
    expect(made(client).theme).toHaveProperty("x-look");
  });

  it("gives way to a template that is picked", async () => {
    const client = vaultWithLook();
    useWorkspace.setState({ client, notes: [] });
    useDecks.setState({ draftProject: "Talks" });
    show();
    const box = (await screen.findByRole("checkbox", { name: "Start with the look of “Talks”" })) as HTMLInputElement;
    fireEvent.click(screen.getByRole("radio", { name: /^Dark/ }));
    expect(box.checked).toBe(false);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Quarterly review" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(client.createDeck).toHaveBeenCalled());
    expect(made(client).theme.name).toBe("Dark");
    expect(made(client).theme).not.toHaveProperty("x-look");
  });
});
