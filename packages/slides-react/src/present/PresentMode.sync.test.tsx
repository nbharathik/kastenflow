import type { Deck, Slide } from "@kasten-slides/wasm";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { plainDeck } from "../render/testing/decks.ts";
import { PresentMode } from "./PresentMode.tsx";
import type { PresentMessage } from "./sync.ts";
import { echoBus } from "./wire.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const slide = (id: string): Slide => ({ id, layout: "blank", elements: [] });
const deckOf = (...slides: Slide[]): Deck => ({ ...plainDeck([]).deck, slides });

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  vi.useRealTimers();
  await act(async () => root.unmount());
  host.remove();
});

const wait = (ms = 30) => act(async () => void (await new Promise((done) => setTimeout(done, ms))));
const present = () => host.querySelector<HTMLElement>(".slides section.present:not(.stack)")?.getAttribute("data-slide");

async function show(deck: Deck, props: Partial<Parameters<typeof PresentMode>[0]> = {}) {
  const onExit = vi.fn();
  await act(async () => root.render(<PresentMode deck={deck} start={0} imageUrl={() => undefined} onExit={onExit} {...props} />));
  await wait(60);
  return onExit;
}

describe("the show keeps the presenter's window in touch", () => {
  it("sends the deck when it starts, then a beat every 2 s for as long as the show is up, and none after it", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const bus = echoBus();
    const heard: string[] = [];
    bus.end("presenter").subscribe((m) => heard.push(m.type));
    await show(deckOf(slide("a"), slide("b")), { sync: bus.end("show") });
    expect(heard.filter((type) => type === "deck")).toHaveLength(1);
    expect(heard.filter((type) => type === "beat")).toHaveLength(0);
    await act(async () => void vi.advanceTimersByTime(2000));
    expect(heard.filter((type) => type === "beat")).toHaveLength(1);
    await act(async () => void vi.advanceTimersByTime(4000));
    expect(heard.filter((type) => type === "beat")).toHaveLength(3);
    await act(async () => root.unmount());
    root = createRoot(host);
    await act(async () => void vi.advanceTimersByTime(10_000));
    expect(heard.filter((type) => type === "beat")).toHaveLength(3);
  });

  it("gives the deck again to a window that asks, and says nothing larger than a position after that", async () => {
    const bus = echoBus();
    const presenter = bus.end("presenter");
    const heard: string[] = [];
    presenter.subscribe((m) => heard.push(m.type));
    await show(deckOf(slide("a"), slide("b")), { sync: bus.end("show") });
    presenter.post({ type: "hello" });
    await wait();
    expect(heard.filter((type) => type === "deck")).toHaveLength(2);
    heard.length = 0;
    presenter.post({ type: "state", state: { indexh: 1, indexv: 0 } });
    await wait();
    expect(present()).toBe("b");
    expect(heard).toEqual([]);
  });

  it("leaves when the presenter's window says to end the show", async () => {
    const bus = echoBus();
    const presenter = bus.end("presenter");
    const onExit = await show(deckOf(slide("a")), { sync: bus.end("show") });
    expect(onExit).not.toHaveBeenCalled();
    presenter.post({ type: "end" });
    await wait();
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it("moves to another screen when the presenter's window asks, and keeps the slide it was on", async () => {
    const bus = echoBus();
    const presenter = bus.end("presenter");
    const screens = { list: async () => [], swap: vi.fn(), moveTo: vi.fn() };
    const onExit = await show(deckOf(slide("a"), slide("b")), { sync: bus.end("show"), screens });
    presenter.post({ type: "state", state: { indexh: 1, indexv: 0 } });
    await wait();
    presenter.post({ type: "screen", target: "swap" });
    await wait();
    expect(screens.swap).toHaveBeenCalledTimes(1);
    presenter.post({ type: "screen", target: "Projector" });
    await wait();
    expect(screens.moveTo).toHaveBeenCalledWith("Projector");
    expect(present()).toBe("b");
    expect(onExit).not.toHaveBeenCalled();
  });

  it("says when its white screen comes and goes, and follows the other window's word for it without saying it back", async () => {
    const bus = echoBus();
    const presenter = bus.end("presenter");
    const heard: PresentMessage[] = [];
    presenter.subscribe((m) => void heard.push(m));
    const states = () => heard.flatMap((m) => (m.type === "state" ? [{ paused: m.state.paused, white: m.state.white }] : []));
    const white = () => host.querySelector<HTMLElement>(".ks-show-white")?.hidden === false;
    await show(deckOf(slide("a"), slide("b")), { sync: bus.end("show") });
    const press = (key: string) => act(async () => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));
    await press("w");
    await wait();
    expect(states().at(-1)).toEqual({ paused: false, white: true });
    // A window that opens now is told of it with the deck.
    presenter.post({ type: "hello" });
    await wait();
    expect(heard.findLast((m) => m.type === "deck")).toMatchObject({ state: { white: true } });
    await press("b");
    await wait();
    expect(states().at(-1)).toEqual({ paused: true, white: false });
    // The presenter brings the slide back, then puts the white screen up.
    const said = states().length;
    presenter.post({ type: "state", state: { indexh: 1, indexv: 0, paused: false, white: false } });
    await wait();
    expect([host.querySelector(".reveal.paused"), white(), present()]).toEqual([null, false, "b"]);
    presenter.post({ type: "state", state: { indexh: 1, indexv: 0, paused: false, white: true } });
    await wait();
    expect(white()).toBe(true);
    // What is said on the way (the slide, the end of the black screen) comes from the other window's own word, so nothing is echoed.
    expect(states()).toHaveLength(said);
    // A click there brings the slide back here, and is not a click on what is under the white screen.
    presenter.post({ type: "click", at: { slide: "b", x: 0.5, y: 0.5 } });
    await wait();
    expect(white()).toBe(false);
    expect(states().at(-1)).toEqual({ paused: false, white: false });
  });

  it("does not jump back to its own old position when the link gives it its own words", async () => {
    const bus = echoBus();
    // The core's old way: every window hears every word, its own among them.
    const presenter = bus.end("presenter");
    const state: number[] = [];
    presenter.subscribe((m) => m.type === "state" && state.push(m.state.indexh));
    await show(deckOf(slide("a"), slide("b"), slide("c")), { sync: bus.end("show") });
    for (const code of [39, 39]) await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", keyCode: code, bubbles: true, cancelable: true })));
    await wait();
    expect(present()).toBe("c");
    expect(state.at(-1)).toBe(2);
  });
});
