// @vitest-environment jsdom
import { cleanup } from "@testing-library/react";
import type { Deck } from "@kasten-slides/wasm";
import { afterEach, describe, expect, it, vi } from "vitest";

import { themeNamed } from "../text/test-support.ts";
import { mountPrintLayout, pagesOf, printDeck } from "./print.tsx";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A deck of four slides: plain, with three steps, hidden, and a backup. */
async function deckOf(): Promise<Deck> {
  const slide = (id: string, extra: Record<string, unknown> = {}) => ({ id, layout: "blank", elements: [], notes: `notes of ${id}`, ...extra });
  return {
    format: "kasten-deck",
    formatVersion: 1,
    title: "Print",
    size: { w: 960, h: 540 },
    theme: await themeNamed("Light"),
    present: { slideNumbers: true, stepLabel: "Step {n} / {total}" },
    slides: [slide("s-1"), slide("s-2", { steps: 3 }), slide("s-3", { hidden: true }), slide("s-4", { backup: true })],
  } as unknown as Deck;
}

describe("the pages of a printout", () => {
  it("are the slides that are not hidden, each once at its last step", async () => {
    const pages = pagesOf(await deckOf(), { steps: "final", notes: false });
    expect(pages.map((p) => [p.slide.id, p.step])).toEqual([["s-1", undefined], ["s-2", 3], ["s-4", undefined]]);
  });

  it("are one for every step of a slide that has steps, when asked", async () => {
    const pages = pagesOf(await deckOf(), { steps: "each", notes: false });
    expect(pages.map((p) => [p.slide.id, p.step])).toEqual([["s-1", undefined], ["s-2", 0], ["s-2", 1], ["s-2", 2], ["s-2", 3], ["s-4", undefined]]);
  });

  it("number slides among those printed", async () => {
    expect(pagesOf(await deckOf(), { steps: "final", notes: false }).map((p) => p.number)).toEqual([1, 2, 3]);
  });
});

describe("the printout in the page", () => {
  it("is put in and taken out again, with its own page size", async () => {
    const unmount = await mountPrintLayout(await deckOf(), () => undefined, { steps: "final", notes: false });
    expect(document.querySelectorAll(".ks-print-page")).toHaveLength(3);
    expect(document.querySelector("style[data-ks-print]")?.textContent).toContain("size: 960px 540px");
    unmount();
    expect(document.querySelector(".ks-print-root")).toBeNull();
    expect(document.querySelector("style[data-ks-print]")).toBeNull();
  });

  it("puts the speaker notes under the slide on a handout", async () => {
    const unmount = await mountPrintLayout(await deckOf(), () => undefined, { steps: "final", notes: true });
    expect(document.querySelector("style[data-ks-print]")?.textContent).toContain("size: 794px 1123px");
    expect(document.querySelectorAll(".ks-print-notes")[0]?.textContent).toContain("notes of s-1");
    unmount();
  });
});

describe("printing", () => {
  const image = (src: string) => ({ id: "p", type: "image", x: 0, y: 0, w: 100, h: 100, src, alt: "" });
  const layouts = () => document.querySelectorAll(".ks-print-root, style[data-ks-print]").length;
  const settled = async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
  };
  /** A deck with a picture that never loads (jsdom loads none). */
  async function pictured(): Promise<Deck> {
    const deck = await deckOf();
    return { ...deck, slides: [{ ...deck.slides[0], elements: [image("a.png")] }] } as unknown as Deck;
  }

  it("opens the dialog on the printout, and takes the printout out when the dialog closes", async () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    const done = printDeck(await deckOf(), () => undefined);
    await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(layouts()).toBe(2);
    window.dispatchEvent(new Event("afterprint"));
    await done;
    expect(layouts()).toBe(0);
  });

  it("takes it out with the next click where nothing says that the dialog closed", async () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    const done = printDeck(await deckOf(), () => undefined);
    await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    await settled();
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await done;
    expect(layouts()).toBe(0);
  });

  it("does not wait for ever for a picture that never comes", async () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    const deck = await pictured();
    vi.useFakeTimers();
    const done = printDeck(deck, () => "https://example.com/a.png");
    await settled();
    expect(document.querySelector(".ks-print-root img")).not.toBeNull();
    expect(print).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(print).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event("afterprint"));
    await done;
  });

  it("prints once when it is asked for twice, with one printout in the page", async () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    const first = printDeck(await pictured(), () => "https://example.com/a.png");
    await settled();
    const second = printDeck(await deckOf(), () => undefined);
    await first;
    expect(document.querySelectorAll(".ks-print-root")).toHaveLength(1);
    expect(document.querySelectorAll(".ks-print-page")).toHaveLength(3);
    await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    window.dispatchEvent(new Event("afterprint"));
    await second;
    expect(print).toHaveBeenCalledTimes(1);
    expect(layouts()).toBe(0);
  });

  it("leaves nothing in the page and says so when the dialog cannot be opened", async () => {
    vi.stubGlobal("print", vi.fn(async () => Promise.reject(new Error("printing is not allowed"))));
    await expect(printDeck(await deckOf(), () => undefined)).rejects.toThrow("printing is not allowed");
    expect(layouts()).toBe(0);
  });

  it("says why there is nothing to print when every slide is hidden", async () => {
    const deck = await deckOf();
    const hidden = { ...deck, slides: deck.slides.map((slide) => ({ ...slide, hidden: true })) };
    await expect(printDeck(hidden, () => undefined)).rejects.toThrow("Every slide in this deck is hidden.");
    expect(layouts()).toBe(0);
  });

  it("prints the other slides when one cannot be drawn", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const deck = await deckOf();
    const { elements: _gone, ...broken } = deck.slides[0]!;
    const unmount = await mountPrintLayout({ ...deck, slides: [broken as never, ...deck.slides.slice(1)] }, () => undefined);
    expect(document.querySelectorAll(".ks-print-page")).toHaveLength(3);
    expect(document.querySelectorAll(".ks-print-page")[0]?.textContent).toBe("This slide could not be drawn.");
    unmount();
    said.mockRestore();
  });
});
