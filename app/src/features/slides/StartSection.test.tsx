// The start row of the Slides page: the designs as pictures, one press to a deck, and what it remembers for each vault.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { DeckEngine, builtInThemes, loadSlides } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { VaultClient } from "../../lib/vault/types";
import { useChat } from "../chat/store";
import type { ChatProvider } from "../chat/types";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { openVaultWindow } from "../workspace/vault-window";
import { makeDeck } from "./make-deck";
import { resetStartKept, startKept } from "./start-kept";
import { StartSection, tilesIn } from "./StartSection";
import { useDecks } from "./store";

const WIDTH = 1000;

/** Pictures are drawn as they come into view: here everything is in view at once. */
class AllInView {
  constructor(private readonly report: IntersectionObserverCallback) {}
  observe(target: Element) {
    this.report([{ isIntersecting: true, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
  unobserve() {}
  disconnect() {}
}

beforeAll(async () => {
  await loadSlides(await readFile(join(import.meta.dirname, "../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm")));
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => WIDTH });
});

let vault: MemoryVault;
let client: VaultClient;
const openPath = vi.fn();
let folders = 0;

beforeEach(async () => {
  vi.stubGlobal("IntersectionObserver", AllInView);
  localStorage.clear();
  resetStartKept();
  openVaultWindow(`/vault-${++folders}`);
  vault = new MemoryVault({});
  client = vault as unknown as VaultClient;
  openPath.mockClear();
  useWorkspace.setState({ client, notes: [], toasts: [], openPath });
  useDecks.setState({ list: [], templates: [], loaded: false, failed: null });
  useChat.setState({ providers: [] });
  await useDecks.getState().load();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useWorkspace.setState({ client: null });
});

const onDesigns = vi.fn();
const onPages = vi.fn();
const show = (more: Partial<Parameters<typeof StartSection>[0]> = {}) => render(<StartSection onDesigns={onDesigns} onPages={onPages} {...more} />);
const places = () => [...document.querySelectorAll<HTMLElement>("[data-row]")];
const names = () => places().map((place) => place.textContent);
/** The names under the pictures, Blank and "All designs" left out. */
const designs = () => [...document.querySelectorAll(".st-name")].map((name) => name.textContent).slice(1);
const place = (name: string) => places().find((each) => each.textContent?.endsWith(name))!;
const settled = () => waitFor(() => expect(designs().length).toBe(tilesIn(WIDTH) - 1));
const list = () => screen.getByRole("grid", { name: "Ways to start a deck" });

async function template(title: string) {
  const engine = DeckEngine.create("Source", "Pitch", 3, { examples: true });
  const path = await vault.createDeckTemplate(title, engine.templateText(title, true, 4));
  engine.dispose();
  await useDecks.getState().load();
  return path;
}

describe("the row", () => {
  it("is Blank, as many designs as fit, and All designs at the end, with the other ways in words", async () => {
    show();
    await settled();
    expect(places()[0]?.textContent).toContain("Blank");
    expect(names().slice(tilesIn(WIDTH))).toEqual(["All designs", "Write a talk", "From a page", "From an outline", "From PowerPoint"]);
    fireEvent.click(place("All designs"));
    expect(onDesigns).toHaveBeenCalledOnce();
    fireEvent.click(place("From a page"));
    expect(onPages).toHaveBeenCalledOnce();
  });

  it("draws each as a real slide", async () => {
    show();
    await settled();
    await waitFor(() => expect(document.querySelectorAll(".st-picture .ks-slide")).toHaveLength(tilesIn(WIDTH)));
  });

  it("begins with the designs used last and the person's own", async () => {
    await template("House style");
    await makeDeck(client, { template: "Serif", examples: true });
    await makeDeck(client, { template: "Bold", examples: false });
    await makeDeck(client, { template: "Light", examples: false });
    show();
    await settled();
    expect(designs().slice(0, 3)).toEqual(["Bold", "Serif", "House style"]);
  });

  it("offers the assistant only when there is one to ask", async () => {
    show();
    await settled();
    expect(names()).not.toContain("Ask the assistant");
    act(() => useChat.setState({ providers: [{ kind: "cli", hasKey: false } as unknown as ChatProvider] }));
    expect(names()).not.toContain("Ask the assistant");
    act(() => useChat.setState({ providers: [{ kind: "anthropic", hasKey: true } as unknown as ChatProvider] }));
    expect(names().at(-1)).toBe("Ask the assistant");
  });
});

describe("a press", () => {
  it("makes one deck of the design at once and opens it, with its one slide empty", async () => {
    show();
    await settled();
    const name = designs()[0]!;
    fireEvent.click(place(name));
    fireEvent.click(place(name));
    await waitFor(() => expect(openPath).toHaveBeenCalledOnce());
    const [made, ...others] = await vault.decks();
    expect(others).toEqual([]);
    expect(openPath).toHaveBeenCalledWith(made!.path, "here");
    const deck = DeckEngine.open((await vault.deck(made!.path)).text).deck;
    expect(deck.theme.name).toBe(name);
    expect(deck.slides).toHaveLength(1);
  });

  it("leaves nothing written on the first slide, whatever the design, so that the editor waits for the title", async () => {
    for (const name of builtInThemes()) {
      const path = await makeDeck(client, { template: name, examples: false });
      const { slides } = DeckEngine.open((await vault.deck(path)).text).deck;
      expect(slides, name).toHaveLength(1);
      const written = slides[0]!.elements.filter((element) => !element.placeholder || (element.type === "text" && element.text.paragraphs.some((p) => p.runs.some((run) => run.t))));
      expect(written, name).toEqual([]);
    }
  });

  it("makes a deck of one of the person's own templates, beside with Space", async () => {
    await template("House style");
    show();
    await settled();
    fireEvent.focus(list());
    fireEvent.click(place("House style"));
    await waitFor(() => expect(openPath).toHaveBeenCalledOnce());
    fireEvent.keyDown(list(), { key: " " });
    await waitFor(() => expect(openPath).toHaveBeenCalledTimes(2));
    expect(openPath.mock.calls[1]![1]).toBe("right");
  });

  it("says why when the vault refuses", async () => {
    vi.spyOn(vault, "createDeck").mockRejectedValue(new Error("The vault is read only"));
    show();
    fireEvent.click(place("Blank"));
    await waitFor(() => expect(useWorkspace.getState().toasts.at(-1)?.text).toBe("The vault is read only"));
    expect(openPath).not.toHaveBeenCalled();
  });
});

describe("what it remembers", () => {
  it("shows the last row in the first frame, before the decks are read", async () => {
    await makeDeck(client, { template: "Bold", examples: false });
    show();
    await settled();
    const before = names();
    cleanup();
    resetStartKept();
    useDecks.setState({ loaded: false, templates: [] });
    show();
    expect(names()).toEqual(before);
  });

  it("keeps its order under the pointer, and takes the new one when it leaves", async () => {
    const { container } = show();
    await settled();
    const before = designs();
    const last = before.at(-1)!;
    const row = container.querySelector(".st-list")!.parentElement!;
    fireEvent.pointerEnter(row);
    await act(async () => void (await makeDeck(client, { template: last, examples: false })));
    expect(startKept().used[0]).toBe(last);
    expect(designs()).toEqual(before);
    fireEvent.pointerLeave(row);
    expect(designs()[0]).toBe(last);
  });

  it("stays folded for this vault, and not for another", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Start a deck" }));
    expect(places()).toEqual([]);
    cleanup();
    resetStartKept();
    show();
    expect(screen.getByRole("button", { name: "Start a deck" }).getAttribute("aria-expanded")).toBe("false");
    cleanup();
    openVaultWindow(`/vault-${++folders}`);
    show();
    expect(places().length).toBeGreaterThan(0);
  });
});

describe("the keys", () => {
  it("go through the pictures and down to the words, and past either end to the sections beside it", async () => {
    const onLeave = vi.fn();
    show({ onLeave });
    await settled();
    const press = (key: string) => fireEvent.keyDown(list(), { key });
    const at = () => document.querySelector("[data-current]")?.textContent;
    press("ArrowDown");
    expect(at()).toContain("Blank");
    press("ArrowUp");
    expect(onLeave).toHaveBeenLastCalledWith("up");
    press("ArrowDown");
    expect(at()).toBe("Write a talk");
    press("ArrowRight");
    expect(at()).toBe("From a page");
    press("ArrowDown");
    expect(onLeave).toHaveBeenLastCalledWith("down");
    onPages.mockClear();
    press("Enter");
    expect(onPages).toHaveBeenCalledOnce();
    expect(list().tabIndex).toBe(0);
  });
});
