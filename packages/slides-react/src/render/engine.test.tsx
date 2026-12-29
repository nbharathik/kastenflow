// A page that shows a deck and has no editor in it (a deck in a note, the home of the slides) never asked for the engine. A slide with code
// or a chart on it asks by itself, shows the rest meanwhile, and is whole once the engine is there.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { Deck, Element } from "@kasten-slides/wasm";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SlideView } from "./SlideView.tsx";
import { plainDeck } from "./testing/decks.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const words = { type: "text", id: "words", x: 10, y: 10, w: 200, h: 40, text: { paragraphs: [{ runs: [{ t: "Beside it" }] }] } } as Element;
const code = { type: "code", id: "code", language: "python", code: "return 1\n", x: 10, y: 100, w: 300, h: 100 } as Element;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const show = (elements: Element[]) => {
  const { deck, slide } = plainDeck(elements);
  return act(async () => root.render(<SlideView deck={deck as Deck} slide={slide} number={1} count={1} />));
};
async function until(there: () => boolean): Promise<void> {
  for (let turn = 0; turn < 500 && !there(); turn++) await act(async () => void (await new Promise((done) => setTimeout(done, 20))));
  expect(there()).toBe(true);
}
const element = (id: string) => host.querySelector(`[data-el="${id}"]`);

it("asks for the engine only where a slide needs it, says what it could not draw, and draws it the next time", async () => {
  const fetched = vi.fn(async (): Promise<Response> => {
    throw new Error("no network");
  });
  vi.stubGlobal("fetch", fetched);
  await show([words]);
  expect(element("words")).not.toBeNull();
  expect(fetched).not.toHaveBeenCalled();

  // It cannot be had: the element is a box with its name on it, and what is beside it is there.
  await show([words, { type: "group", id: "group", x: 0, y: 0, w: 400, h: 300, children: [code] } as Element]);
  expect(element("words")).not.toBeNull();
  await until(() => element("code")?.querySelector(".ks-raw") !== null && element("code") !== null);
  expect(fetched).toHaveBeenCalledTimes(1);

  // The next slide that needs it asks again. Until it has come nothing stands in its place, and then the code does.
  const bytes = new Uint8Array(await readFile(join(import.meta.dirname, "../../../slides-wasm/pkg/slides_wasm_bg.wasm")));
  let give: () => void = () => {};
  const held = new Promise<void>((done) => (give = done));
  fetched.mockImplementation(async () => {
    await held;
    return new Response(bytes, { headers: { "content-type": "application/wasm" } });
  });
  await act(async () => root.unmount());
  root = createRoot(host);
  await show([words, code]);
  expect(element("words")).not.toBeNull();
  expect(element("code")).toBeNull();
  give();
  await until(() => element("code") !== null);
  expect(element("code")?.querySelector(".ks-raw")).toBeNull();
  expect(element("code")?.textContent).toContain("return");
}, 60_000);
