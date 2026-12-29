// The presenter's window is a page of its own: nothing but its own entry loads what a slide is drawn with. So nothing here loads the
// engine for it, and a slide with one of every kind of element has to come out as it does for the audience.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { Deck, Element } from "@kasten-slides/wasm";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { type PresentSync, PresenterWindow, linkOver } from "../presenter-entry.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const REPO = join(import.meta.dirname, "../../../..");

const text = (t: string) => ({ paragraphs: [{ runs: [{ t }] }] });

/** One element of every kind: a kind that is added to the format has to be added here. */
const EVERY: { [Kind in Element["type"]]: Omit<Extract<Element, { type: Kind }>, "type" | "id"> } = {
  text: { text: text("Some words") },
  shape: { shape: "rect", text: text("In a shape") },
  line: {},
  connector: { from: { el: "e-text", side: "right" }, to: { el: "e-shape", side: "left" }, route: "straight" },
  image: { src: "assets/figure.png" },
  group: { children: [{ type: "text", id: "e-inner", x: 5, y: 5, w: 80, h: 30, text: text("In a group") }] },
  table: { columns: [100, 100], rows: [{ cells: [{ text: text("One") }, { text: text("Two") }] }] },
  raw: { original: "pptx:chart" },
  code: { language: "python", code: "def f(x):\n    return x + 1\n" },
  math: { latex: "E = mc^2" },
  chat: { messages: [{ role: "user", text: "Hi there" }] },
  "token-probs": { tokens: ["The", " cat"], next: [{ token: " sat", p: 0.6 }] },
  "card-grid": { cards: [{ title: "A card", body: "Its words" }] },
  citation: { keys: ["a2020"] },
  "step-label": {},
  embed: { url: "https://example.com/demo", title: "Demo" },
  video: { src: "assets/clip.mp4" },
  chart: { kind: "bar", title: "Sales", categories: ["Q1", "Q2"], series: [{ name: "North", values: [1, 2] }] },
  timer: { seconds: 60 },
  qr: { data: "https://example.com" },
  audio: { src: "assets/song.mp3", label: "A song" },
};

const KINDS = Object.keys(EVERY) as Element["type"][];

async function deckOfAll(): Promise<Deck> {
  const deck = JSON.parse(await readFile(join(REPO, "fixtures/decks/composites.deck"), "utf8")) as Deck;
  const elements = KINDS.map((type, i) => ({ x: 20 + (i % 5) * 185, y: 20 + Math.floor(i / 5) * 105, w: 170, h: 95, ...EVERY[type], type, id: `e-${type}` }) as unknown as Element);
  return { ...deck, slides: [{ id: "all", layout: "blank", elements }] };
}

/** The two ends of a wire that lives in this page. */
function pair(): [PresentSync, PresentSync] {
  const ears = new Set<(payload: unknown) => void>();
  const wire = () => ({
    send: (payload: unknown) => void queueMicrotask(() => [...ears].forEach((ear) => ear(structuredClone(payload)))),
    listen: (ear: (payload: unknown) => void) => {
      ears.add(ear);
      return () => void ears.delete(ear);
    },
    close: () => {},
  });
  return [linkOver(wire(), "show"), linkOver(wire(), "presenter")];
}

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

it("draws every kind of element, having loaded the engine itself", async () => {
  const engine = readFile(join(REPO, "packages/slides-wasm/pkg/slides_wasm_bg.wasm"));
  const fetched = vi.fn(async (address: unknown) => {
    if (!String(address).endsWith(".wasm")) throw new Error(`nothing else is fetched: ${String(address)}`);
    return new Response(new Uint8Array(await engine), { headers: { "content-type": "application/wasm" } });
  });
  vi.stubGlobal("fetch", fetched);
  const [show, presenter] = pair();
  const deck = await deckOfAll();
  show.subscribe((message) => {
    if (message.type === "hello") show.post({ type: "deck", deck, images: {}, state: { indexh: 0, indexv: 0 }, since: 1 });
  });
  await act(async () => root.render(<PresenterWindow sync={presenter} />));
  const slide = () => host.querySelector<HTMLElement>('.ks-pv-now [data-slide="all"]');
  for (let turn = 0; turn < 500 && !slide(); turn++) await act(async () => void (await new Promise((done) => setTimeout(done, 20))));
  expect(slide()).not.toBeNull();
  // Parts the window loads when it first needs them: all of them are there before anything is judged, or taken away.
  await act(async () => void (await vi.dynamicImportSettled()));
  expect(fetched).toHaveBeenCalledTimes(1);

  const drawn = (type: string) => slide()?.querySelector(`[data-el="e-${type}"]`);
  expect(KINDS.filter((type) => !drawn(type))).toEqual([]);
  // A grey box with the name of the kind on it is what stands for something that could not be drawn: only the kept object may be one.
  expect(KINDS.filter((type) => drawn(type)?.querySelector(".ks-raw"))).toEqual(["raw"]);
  const words = slide()?.textContent ?? "";
  for (const said of ["Some words", "In a shape", "In a group", "return", "Hi there", "sat", "A card", "a2020", "Demo", "Sales", "1:00", "A song"]) expect(words).toContain(said);
}, 60_000);
