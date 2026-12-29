// A window that shows a deck without its editor (a deck in a page, the home of the slides) has not loaded the deck engine, which writes out
// code, charts and embeds. An export draws each slide only once, so it waits for the engine: a file never lacks them without a word.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { Deck, Element } from "@kasten-slides/wasm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { plainDeck } from "../render/testing/decks.ts";

const code = { type: "code", id: "c", language: "python", code: "return 41\n", x: 10, y: 100, w: 300, h: 100 } as Element;
const deck: Deck = plainDeck([code]).deck;
const host = { imageUrl: () => undefined, readImage: async () => undefined };

/** The engine as a window gets it, from its address. */
const engine = vi.fn(async (): Promise<Response> => {
  const bytes = new Uint8Array(await readFile(join(import.meta.dirname, "../../../slides-wasm/pkg/slides_wasm_bg.wasm")));
  return new Response(bytes, { headers: { "content-type": "application/wasm" } });
});

beforeEach(() => {
  // Each test gets the modules anew, and so an engine that nobody has loaded.
  vi.resetModules();
  engine.mockClear();
  vi.stubGlobal("fetch", engine);
});

afterEach(() => vi.unstubAllGlobals());

it("puts code in the web page", async () => {
  const { exportHtml } = await import("./html.ts");
  const { file } = await exportHtml(deck, host);
  const slide = new DOMParser().parseFromString(new TextDecoder().decode(file.bytes), "text/html").querySelector('[data-el="c"]');
  expect(slide?.querySelector(".ks-raw")).toBeNull();
  expect(slide?.textContent).toContain("41");
}, 60_000);

it("puts code in the pictures", async () => {
  const { slidePictures } = await import("./png.ts");
  const drawn: string[] = [];
  await slidePictures(deck, { scope: "all", scale: 1, steps: "final" }, {
    raster: async (html) => (drawn.push(html), new Uint8Array([1])),
    styles: async () => ({ css: "", missing: [] }),
  });
  expect(drawn).toHaveLength(1);
  expect(drawn[0]).toContain('data-el="c"');
  expect(drawn[0]).toContain("41");
}, 60_000);

it("prints code", async () => {
  const { mountPrintLayout } = await import("./print.tsx");
  const remove = await mountPrintLayout(deck, () => undefined);
  expect(document.querySelector('.ks-print-root [data-el="c"]')?.textContent).toContain("41");
  remove();
  expect(document.querySelector(".ks-print-root")).toBeNull();
}, 60_000);

it("says so and makes nothing when the engine is not to be had", async () => {
  engine.mockRejectedValue(new Error("no network"));
  const { exportHtml } = await import("./html.ts");
  await expect(exportHtml(deck, host)).rejects.toThrow("could not be loaded, so nothing was made");
  const { mountPrintLayout } = await import("./print.tsx");
  await expect(mountPrintLayout(deck, () => undefined)).rejects.toThrow("could not be loaded, so nothing was made");
  expect(document.querySelector(".ks-print-root")).toBeNull();
}, 60_000);
