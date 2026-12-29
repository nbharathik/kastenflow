import type { Deck, Slide } from "@kasten-slides/wasm";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { plainDeck } from "../render/testing/decks.ts";
import { loadEngine } from "../test/engine.ts";
import { PresenterWindow, loadView } from "./PresenterWindow.tsx";
import type { PresentMessage } from "./sync.ts";
import { echoBus } from "./wire.ts";

// The presenter's window loaded again, or closed and opened again, in the middle of a talk: it goes on with the timer and the run-through
// it had, and has what the show has to say. Another talk has nothing of the one before.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const slide = (id: string): Slide => ({ id, layout: "blank", elements: [] });
const deck: Deck = { ...plainDeck([]).deck, title: "The talk", slides: [slide("a"), slide("b"), slide("c")] };

let host: HTMLDivElement;
let root: Root;

beforeAll(loadEngine);
beforeAll(loadView);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-11T10:00:00Z"));
  host = document.createElement("div");
  document.body.append(host);
  localStorage.clear();
});

afterEach(async () => {
  vi.useRealTimers();
  await act(async () => root.unmount());
  host.remove();
});

const flush = () =>
  act(async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  });
const press = (key: string) => act(async () => void window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));
const text = (selector: string) => host.querySelector(selector)?.textContent?.replaceAll(/\s+/g, " ").trim() ?? "";
const button = (name: string) => [...host.querySelectorAll("button")].find((one) => one.textContent?.trim() === name);
const click = async (name: string) => {
  // The bar of a run-through is loaded after the view.
  await vi.waitFor(() => expect(button(name), `No button ${name}`).toBeDefined());
  await act(async () => void button(name)?.click());
};

/** A show that gives the talk that began at `since` to a window that asks, with `more` said after the deck. */
function talk(bus: ReturnType<typeof echoBus>, since: number, more: () => PresentMessage[] = () => []) {
  const link = bus.end("show");
  let at = 0;
  link.subscribe((message) => {
    if (message.type === "state") at = message.state.indexh;
    if (message.type !== "hello") return;
    link.post({ type: "deck", deck, images: {}, state: { indexh: at, indexv: 0 }, since });
    for (const one of more()) link.post(one);
  });
  /** Time goes by, with the show saying every two seconds that it is there. */
  const pass = async (ms: number) => {
    for (let gone = 0; gone < ms; gone += 1000) {
      link.post({ type: "beat" });
      await act(async () => void vi.advanceTimersByTime(1000));
    }
  };
  return { link, pass };
}

/** The window, loaded for the first time or once more. */
async function load(bus: ReturnType<typeof echoBus>) {
  root = createRoot(host);
  await act(async () => root.render(<PresenterWindow sync={bus.end("presenter")} />));
  await flush();
}
const loadAgain = async (bus: ReturnType<typeof echoBus>) => {
  await act(async () => root.unmount());
  await load(bus);
};

describe("the presenter's window loaded again in the middle of a talk", () => {
  it("has the timer where it was, stopped if it was stopped", async () => {
    const bus = echoBus();
    const { pass } = talk(bus, Date.now());
    await load(bus);
    await pass(10_000);
    await press("t");
    await pass(5_000);
    await loadAgain(bus);
    await pass(5_000);
    expect(text('[data-fact="timer"]')).toContain("00:10");
    await press("t");
    await pass(5_000);
    await loadAgain(bus);
    expect(text('[data-fact="timer"]')).toContain("00:15");
  });

  it("goes on with a run-through, and does not start it again though the show says it is one", async () => {
    const bus = echoBus();
    const { pass } = talk(bus, Date.now(), () => [{ type: "rehearse" }]);
    const time = () => text('[data-fact="timer"]');
    await load(bus);
    await vi.waitFor(() => expect(button("Pause")).toBeDefined());
    await pass(10_000);
    await press("ArrowRight");
    await pass(4_000);
    await loadAgain(bus);
    await vi.waitFor(() => expect(time()).toBe("00:14"));
    await click("Pause");
    await loadAgain(bus);
    await pass(30_000);
    await vi.waitFor(() => expect(time()).toBe("00:14"));
    expect(text("[role=status].ks-pv-rehearsal-state")).toBe("Rehearsal paused");
    // What each slide took is all there at the end of it, and stays there when the window is loaded once more.
    await click("Resume");
    await click("Finish");
    const rows = () => [...host.querySelectorAll(".ks-pv-summary tbody tr")].map((row) => row.textContent);
    await vi.waitFor(() => expect(rows()).toHaveLength(2));
    const finished = rows();
    expect(finished[0]).toContain("0:10");
    expect(finished[1]).toContain("0:04");
    await loadAgain(bus);
    await vi.waitFor(() => expect(rows()).toEqual(finished));
  });

  it("starts another talk from nothing", async () => {
    const bus = echoBus();
    const first = talk(bus, Date.now());
    await load(bus);
    await first.pass(10_000);
    await press("t");
    await act(async () => root.unmount());
    const other = echoBus();
    const next = talk(other, Date.now());
    await load(other);
    await next.pass(3_000);
    expect(text('[data-fact="timer"]')).toContain("00:03");
  });
});

describe("what the show has to say to the person presenting", () => {
  it("is shown until it is read, and not again though it is said with every deck", async () => {
    const bus = echoBus();
    const { link } = talk(bus, 1, () => [{ type: "note", text: "A picture is missing on slide 3." }]);
    await load(bus);
    expect(text('[data-fact="note"]')).toContain("A picture is missing on slide 3.");
    await click("OK");
    expect(host.querySelector('[data-fact="note"]')).toBeNull();
    link.post({ type: "note", text: "A picture is missing on slide 3." });
    await flush();
    expect(host.querySelector('[data-fact="note"]')).toBeNull();
  });
});
