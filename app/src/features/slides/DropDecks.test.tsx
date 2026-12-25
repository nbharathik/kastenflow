// PowerPoint, PDF and Markdown files dropped on the Slides page: looked at first, made together, taken back together.

import { readFile as readBytes } from "node:fs/promises";
import { join } from "node:path";

import { DeckEngine, loadSlides } from "@kasten-slides/wasm";
import { cleanup, createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { VaultClient } from "../../lib/vault/types";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { DropDecks } from "./DropDecks";
import { draftOf } from "./read-markdown";
import { pagesDeck, readPdf, slideSize } from "./read-pdf";
import { useDecks } from "./store";

const FIXTURES = join(import.meta.dirname, "../../../../fixtures");
const WIDTH = 160;

beforeAll(async () => {
  await loadSlides(await readBytes(join(import.meta.dirname, "../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm")));
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => WIDTH });
  // Node's own takes no Blob of the test page.
  Object.assign(URL, { createObjectURL: () => "blob:test", revokeObjectURL: () => {} });
});

let vault: MemoryVault;
const openPath = vi.fn();
beforeEach(() => {
  vault = new MemoryVault({});
  openPath.mockClear();
  useWorkspace.setState({ client: vault as unknown as VaultClient, notes: [], toasts: [], openPath });
  useDecks.setState({ list: [], templates: [], loaded: false, failed: null });
});
afterEach(() => {
  cleanup();
  useWorkspace.setState({ client: null });
});

const TALK = "# Why search fails\n\n## The problem\n\n- too many notes\n- no order\n\n![A plot](plot.png)\n\n## What helps\n\nLinks do.\n";
const markdown = (name = "talk.md", text = TALK) => new File([text], name);
async function pptx(name = "python-pptx.pptx") {
  return new File([(await readBytes(join(FIXTURES, "decks/pptx", name))) as BlobPart], name);
}
const page = () => screen.getByText("The page");
function drop(...files: File[]) {
  const event = createEvent.drop(page(), { dataTransfer: { files, items: [], types: ["Files"], dropEffect: "none" } });
  fireEvent(page(), event);
  return event;
}
const show = () =>
  render(
    <DropDecks>
      <p>The page</p>
    </DropDecks>,
  );
const makeButton = () => screen.getByRole("button", { name: /^Make/ }) as HTMLButtonElement;
const lastToast = () => useWorkspace.getState().toasts.at(-1);

describe("dropped files", () => {
  it("are shown first, with their slides and what is lost, and nothing is made", async () => {
    show();
    drop(markdown(), await pptx(), new File(["not a zip"], "broken.pptx"));
    await waitFor(() => expect(makeButton().disabled).toBe(false));
    const rows = screen.getAllByRole("listitem").map((row) => row.textContent);
    expect(rows[0]).toContain("Why search fails3 slides");
    expect(rows[0]).toContain("The picture plot.png is not in the file");
    expect(rows[1]).toMatch(/\d+ slides?/);
    expect(rows[2]).toMatch(/^broken\.pptxCannot be read: .{10,}/);
    expect(document.querySelectorAll(".dd-picture .ks-slide").length).toBeGreaterThan(3);
    expect(makeButton().textContent).toBe("Make 2 decks");
    expect(await vault.decks()).toEqual([]);
    expect(await vault.assets()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await vault.decks()).toEqual([]);
  });

  it("become decks together, and one Undo takes all of them back", async () => {
    show();
    drop(markdown(), markdown("second.md", "## Only this\n\n- a\n"));
    await waitFor(() => expect(makeButton().disabled).toBe(false));
    fireEvent.click(makeButton());
    await waitFor(() => expect(lastToast()?.text).toBe("Made 2 decks"));
    expect((await vault.decks()).map(({ title }) => title).sort()).toEqual(["Why search fails", "second"]);
    expect(openPath).not.toHaveBeenCalled();
    await lastToast()!.action!.run();
    await waitFor(async () => expect(await vault.decks()).toEqual([]));
    expect(await vault.listTrash()).toHaveLength(2);
  });

  it("opens the deck when it is the only one, and Undo leaves one that was worked on since", async () => {
    show();
    drop(markdown());
    await waitFor(() => expect(makeButton().disabled).toBe(false));
    fireEvent.click(makeButton());
    await waitFor(() => expect(openPath).toHaveBeenCalledOnce());
    const [deck] = await vault.decks();
    expect(openPath).toHaveBeenCalledWith(deck!.path);
    const file = await vault.deck(deck!.path);
    const engine = DeckEngine.open(file.text);
    engine.apply("add_slide", { layout: "blank" });
    await vault.saveDeck(deck!.path, engine.save(), file.hash);
    await waitFor(() => expect(lastToast()?.action).toBeTruthy());
    await lastToast()!.action!.run();
    expect(await vault.decks()).toHaveLength(1);
  });

  it("of other kinds are left to the window", () => {
    show();
    expect(drop(new File(["x"], "notes.zip")).defaultPrevented).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(drop(markdown()).defaultPrevented).toBe(true);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});

describe("a Markdown file", () => {
  const titles = (text: string) => {
    const { title, entries } = draftOf(text, "file");
    return [title, ...entries.map((entry) => entry.title)];
  };

  it("has a slide for each heading, and the one above everything names the talk", () => {
    expect(titles(TALK)).toEqual(["Why search fails", "The problem", "What helps"]);
    expect(titles("---\ntags: [x]\n---\n\n# A\n\n- x\n\n# B\n\n- y\n")).toEqual(["file", "A", "B"]);
  });

  it("without headings is cut at its dividers, but not inside code", () => {
    expect(titles("First\n\n- a\n\n---\n\nSecond\n\n```\n---\n```\n")).toEqual(["file", "First", "Second"]);
  });

  it("with nothing in it makes no deck", () => {
    expect(draftOf("\n\n", "file").entries).toEqual([]);
  });
});

describe("a PDF", () => {
  it("has slides in the shape of its first page, with other pages whole in the middle", () => {
    const { deck } = DeckEngine.open(pagesDeck("Paper", [{ src: "assets/1.png", w: 1600, h: 900 }, { src: "assets/2.png", w: 600, h: 800 }]));
    expect(deck.size).toMatchObject({ w: 960, h: 540 });
    expect(deck.slides).toHaveLength(2);
    const [first, second] = deck.slides.map((slide) => slide.elements[0]!);
    expect(first).toMatchObject({ type: "image", src: "assets/1.png", x: 0, y: 0, w: 960, h: 540, alt: "Page 1 of Paper" });
    expect(second).toMatchObject({ src: "assets/2.png", x: 277.5, y: 0, w: 405, h: 540 });
    expect(slideSize({ w: 595, h: 842 })).toEqual({ w: 678, h: 960 });
  });

  it("that is no PDF says why", async () => {
    await expect(readPdf(new File(["words"], "x.pdf"))).rejects.toThrow();
  });
});
