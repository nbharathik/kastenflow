import type { Deck, Slide } from "@kasten-slides/wasm";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { plainDeck } from "../render/testing/decks.ts";
import { loadEngine } from "../test/engine.ts";
import { Presenter, elapsedText, moveOfKey, stepText } from "./Presenter.tsx";
import { PresenterWindow, presenterOf, loadView } from "./PresenterWindow.tsx";
import { type Position } from "./plan.ts";
import { type PresentMessage, memorySyncPair } from "./sync.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const slide = (id: string, extra: Partial<Slide> = {}): Slide => ({ id, layout: "blank", elements: [], ...extra });
const deckOf = (...slides: Slide[]): Deck => ({ ...plainDeck([]).deck, title: "The talk", slides });

let host: HTMLDivElement;
let root: Root;

beforeAll(loadEngine);
beforeAll(loadView);

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  localStorage.clear();
});

afterEach(async () => {
  vi.useRealTimers();
  await act(async () => root.unmount());
  host.remove();
});

const render = (ui: React.ReactElement) => act(async () => root.render(ui));
const press = (key: string, init: KeyboardEventInit = {}) => act(async () => void window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init })));
const text = (selector: string) => host.querySelector(selector)?.textContent?.replaceAll(/\s+/g, " ").trim();
const fact = (name: string) => text(`[data-fact="${name}"]`);

describe("the presenter's view", () => {
  const deck = deckOf(slide("a", { notes: "Say **hello**" }), slide("b", { steps: 3, notes: "- one\n- two" }), slide("c"));
  const view = (position: Position, extra: Partial<Parameters<typeof Presenter>[0]> = {}) => (
    <Presenter deck={deck} imageUrl={() => undefined} position={position} paused={false} since={Date.now()} onGo={() => {}} {...extra} />
  );

  it("shows which slide, how many steps of it, and the deck's name", async () => {
    await render(view({ h: 1, v: 0, f: 0 }));
    expect(text(".ks-pv-title")).toBe("The talk");
    expect(fact("slide")).toBe("Slide 2 / 3");
    expect(fact("step")).toBe("Step 1 / 3");
    await render(view({ h: 0, v: 0, f: -1 }));
    expect(fact("step")).toBeUndefined();
  });

  it("shows the speaker notes of the slide, as they are written", async () => {
    await render(view({ h: 0, v: 0, f: -1 }));
    expect(host.querySelector(".ks-pv-notes-text strong")?.textContent).toBe("hello");
    await render(view({ h: 1, v: 0, f: -1 }));
    expect([...host.querySelectorAll(".ks-pv-notes-text li")].map((li) => li.textContent)).toEqual(["one", "two"]);
    await render(view({ h: 2, v: 0, f: -1 }));
    expect(text(".ks-pv-notes-text")).toBe("No notes on this slide.");
  });

  it("shows the slide that comes next and after how many clicks, or the end", async () => {
    await render(view({ h: 1, v: 0, f: 0 }));
    expect(text(".ks-pv-next .ks-pv-heading")).toBe("Next");
    expect(text(".ks-pv-next-line")).toBe("after 2 more steps here");
    await render(view({ h: 1, v: 0, f: 2 }));
    expect(text(".ks-pv-next-line")).toBeUndefined();
    await render(view({ h: 2, v: 0, f: -1 }));
    expect(text(".ks-pv-next .ks-pv-heading")).toBe("End of the talk");
    expect(host.querySelector(".ks-pv-next .ks-show-scroll-frame")).toBeNull();
  });

  it("dims the notes that were said before the last click, where the notes say when it comes", async () => {
    const clicks = deckOf(slide("a", { steps: 2, notes: "First\n\n[click]\n\nSecond\n\n[click] Third" }));
    const said = () => [...host.querySelectorAll<HTMLElement>(".ks-pv-notes-part")].map((part) => [part.textContent, part.dataset.said !== undefined]);
    await render(view({ h: 0, v: 0, f: -1 }, { deck: clicks }));
    expect(said()).toEqual([["First", false], ["Second", false], ["Third", false]]);
    await render(view({ h: 0, v: 0, f: 0 }, { deck: clicks }));
    expect(said()).toEqual([["First", true], ["Second", false], ["Third", false]]);
  });

  it("asks for a move with the keys, the arrows, space, the page keys, N and P, and Home and End", async () => {
    const onGo = vi.fn();
    await render(view({ h: 1, v: 0, f: -1 }, { onGo }));
    await press("ArrowRight");
    await press("PageDown");
    await press(" ");
    await press("ArrowLeft");
    await press(" ", { shiftKey: true });
    await press("Home");
    await press("End");
    expect(onGo.mock.calls.map(([position]) => position)).toEqual([
      { h: 1, v: 0, f: 0 },
      { h: 1, v: 0, f: 0 },
      { h: 1, v: 0, f: 0 },
      { h: 0, v: 0, f: -1 },
      { h: 0, v: 0, f: -1 },
      { h: 0, v: 0, f: -1 },
      { h: 2, v: 0, f: -1 },
    ]);
  });

  it("makes down and up step like right and left in a deck without backup slides", async () => {
    const onGo = vi.fn();
    await render(view({ h: 0, v: 0, f: -1 }, { onGo }));
    await press("ArrowDown");
    expect(onGo).toHaveBeenLastCalledWith({ h: 1, v: 0, f: -1 });
  });

  it("asks for the black screen with B and its button, and says how to take it away", async () => {
    const onGo = vi.fn();
    await render(view({ h: 0, v: 0, f: -1 }, { onGo }));
    await press("b");
    expect(onGo).toHaveBeenLastCalledWith({ h: 0, v: 0, f: -1 }, true);
    await render(view({ h: 0, v: 0, f: -1 }, { onGo, paused: true }));
    const black = () => [...host.querySelectorAll<HTMLButtonElement>(".ks-pv-tools button")].find((one) => one.textContent?.includes("Black"));
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(black()?.getAttribute("aria-pressed")).toBe("true");
    });
    black()?.click();
    expect(onGo).toHaveBeenLastCalledWith({ h: 0, v: 0, f: -1 }, false);
  });

  it("brings the slide back with every key that would move the talk while the screen is black or white, and does nothing else that time", async () => {
    const here = { h: 1, v: 0, f: -1 };
    for (const blank of [{ paused: true }, { white: true }]) {
      const onGo = vi.fn();
      const onEnd = vi.fn();
      await render(view(here, { onGo, onEnd, ...blank }));
      for (const key of ["ArrowRight", "ArrowLeft", "ArrowDown", "PageDown", "PageUp", " ", "Enter", "Escape", "Home", "End", "n"]) {
        onGo.mockClear();
        await press(key);
        expect(onGo.mock.calls, key).toEqual([[here, false]]);
        // Held down, the key does not go on to move the talk.
        await render(view(here, { onGo, onEnd }));
        await press(key, { repeat: true });
        expect(onGo, key).toHaveBeenCalledTimes(1);
        await render(view(here, { onGo, onEnd, ...blank }));
      }
      expect(onEnd).not.toHaveBeenCalled();
      expect(text('.ks-pv-head [role="status"]')).toBe(`The audience sees a ${"white" in blank ? "white" : "black"} screen`);
      // The buttons do as the keys do.
      onGo.mockClear();
      for (const button of host.querySelectorAll<HTMLButtonElement>(".ks-pv-controls button")) button.click();
      expect(onGo.mock.calls).toEqual([[here, false], [here, false]]);
    }
  });

  it("shows the slide that was asked for by its number, and lets one be picked in the grid, while the screen is black", async () => {
    const onGo = vi.fn();
    const at = { h: 0, v: 0, f: -1 };
    await render(view(at, { onGo, paused: true }));
    await press("3");
    await press("Enter");
    expect(onGo.mock.calls).toEqual([[{ h: 2, v: 0, f: -1 }, false]]);
    onGo.mockClear();
    await press("g");
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(host.querySelector(".ks-pv-over-grid .ks-pv-pick")).not.toBeNull();
    });
    host.querySelectorAll<HTMLButtonElement>(".ks-pv-over-grid .ks-pv-pick")[1]?.click();
    expect(onGo.mock.calls).toEqual([[{ h: 1, v: 0, f: -1 }, false]]);
  });

  it("finds a slide by its number or by words on it, with its own keys, and never moves the talk meanwhile", async () => {
    const onGo = vi.fn();
    const there = async (selector: string) =>
      vi.waitFor(async () => {
        await act(async () => {});
        expect(host.querySelector(selector)).not.toBeNull();
      });
    const chosen = () => host.querySelector('.ks-pv-over-grid [aria-selected="true"]')?.getAttribute("aria-label");
    // The keys go to the field, which has the focus.
    const type = (key: string) => act(async () => void document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));
    const write = (value: string) =>
      act(async () => {
        const field = document.activeElement as HTMLInputElement;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(field, value);
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
    await render(view({ h: 0, v: 0, f: -1 }, { onGo }));
    await press("g");
    await there(".ks-pv-over-grid .ks-pv-pick");
    expect(chosen()).toContain("Slide 1");
    await type("ArrowRight");
    await type("PageDown");
    expect(chosen()).toContain("Slide 3");
    await type("ArrowLeft");
    expect(chosen()).toContain("Slide 2");
    for (const key of [" ", "b", "."]) await type(key);
    expect(onGo).not.toHaveBeenCalled();
    // "One" is in the notes of the second slide, and "hello" in those of the first.
    await write("HELLO");
    expect(host.querySelectorAll(".ks-pv-over-grid .ks-pv-pick")).toHaveLength(1);
    expect(chosen()).toContain("Slide 1");
    await write("3");
    await type("Enter");
    expect(onGo.mock.calls).toEqual([[{ h: 2, v: 0, f: -1 }, false]]);
    expect(host.querySelector(".ks-pv-over-grid")).toBeNull();
    onGo.mockClear();
    await press("?");
    await there(".ks-pv-keys");
    for (const key of ["ArrowRight", " ", "PageDown"]) await press(key);
    expect(onGo).not.toHaveBeenCalled();
  });

  it("knows the show's keys: a clicker's full stop, W and the comma, F, O and the list of the keys", async () => {
    const onGo = vi.fn();
    const onLook = vi.fn();
    const at = { h: 0, v: 0, f: -1 };
    await render(view(at, { onGo, onLook }));
    for (const key of [".", "/", ";", "B"]) await press(key);
    expect(onGo.mock.calls).toEqual(Array(4).fill([at, true]));
    for (const key of ["w", ","]) await press(key);
    await press("f");
    expect(onLook.mock.calls).toEqual([[{ white: true }], [{ white: true }], [{ fullscreen: true }]]);
    await press("?");
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(host.querySelector('[role="dialog"][aria-label="Keyboard shortcuts"]')).not.toBeNull();
    });
    const list = text(".ks-pv-keys");
    for (const what of ["Next step, then the next slide", "White screen", "Pause or start the timer", "Larger and smaller notes"]) expect(list).toContain(what);
    await press("Escape");
    expect(host.querySelector(".ks-pv-keys")).toBeNull();
    // A key that loads the page again is taken: it would lose the place in the talk for a moment.
    const reload = new KeyboardEvent("keydown", { key: "r", ctrlKey: true, cancelable: true });
    window.dispatchEvent(reload);
    expect(reload.defaultPrevented).toBe(true);
  });

  it("does not offer the show's white screen and full screen where the show cannot be asked for them", async () => {
    await render(view({ h: 0, v: 0, f: -1 }));
    await press("?");
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(host.querySelector(".ks-pv-keys")).not.toBeNull();
    });
    expect(text(".ks-pv-keys")).not.toContain("White screen");
    expect(text(".ks-pv-keys")).not.toContain("Full screen");
  });

  it("has buttons for next and back, off where there is nowhere to go", async () => {
    const onGo = vi.fn();
    await render(view({ h: 0, v: 0, f: -1 }, { onGo }));
    const [back, next] = [...host.querySelectorAll<HTMLButtonElement>(".ks-pv-controls button")];
    expect(back?.disabled).toBe(true);
    expect(next?.disabled).toBe(false);
    next?.click();
    expect(onGo).toHaveBeenCalledWith({ h: 1, v: 0, f: -1 });
  });

  it("changes the size of the notes with + and -, also with Ctrl, and keeps it", async () => {
    await render(view({ h: 0, v: 0, f: -1 }));
    const size = () => host.querySelector<HTMLElement>(".ks-pv-notes-text")?.style.fontSize;
    expect(size()).toBe("20px");
    await press("+");
    expect(size()).toBe("24px");
    await press("=", { metaKey: true });
    expect(size()).toBe("28px");
    await press("-", { ctrlKey: true });
    await press("-");
    await press("-", { ctrlKey: true });
    expect(size()).toBe("18px");
    expect(localStorage.getItem("kasten-slides-presenter-notes-size")).toBe("18");
    await press("0", { ctrlKey: true });
    expect(size()).toBe("20px");
    // It comes back as it was left.
    await press("+", { ctrlKey: true });
    await act(async () => root.unmount());
    root = createRoot(host);
    await render(view({ h: 0, v: 0, f: -1 }));
    expect(size()).toBe("24px");
  });

  it("does not let the browser zoom the page on Ctrl +", async () => {
    await render(view({ h: 0, v: 0, f: -1 }));
    const event = new KeyboardEvent("keydown", { key: "+", ctrlKey: true, cancelable: true });
    await act(async () => void window.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
  });

  it("times the talk, and starts the time again", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 29, 10, 0, 0));
    const since = Date.now();
    await render(view({ h: 0, v: 0, f: -1 }, { since }));
    expect(fact("timer")).toContain("00:00");
    await act(async () => void vi.advanceTimersByTime(65_000));
    expect(fact("timer")).toContain("01:05");
    expect(fact("clock")).toBe("10:01");
    await press("r");
    await act(async () => void vi.advanceTimersByTime(2000));
    expect(fact("timer")).toContain("00:02");
  });

  it("has a Close button only when it can close", async () => {
    await render(view({ h: 0, v: 0, f: -1 }));
    const close = () => [...host.querySelectorAll<HTMLButtonElement>(".ks-pv-head > .ks-pv-button")].find((b) => b.textContent === "Close");
    expect(close()).toBeUndefined();
    const onClose = vi.fn();
    await render(view({ h: 0, v: 0, f: -1 }, { onClose }));
    close()?.click();
    expect(onClose).toHaveBeenCalled();
  });
});

describe("the words of the view", () => {
  it("time as minutes and seconds, and hours once there are some", () => {
    expect(elapsedText(0)).toBe("00:00");
    expect(elapsedText(59_999)).toBe("00:59");
    expect(elapsedText(61_000)).toBe("01:01");
    expect(elapsedText(3_600_000 + 125_000)).toBe("1:02:05");
    expect(elapsedText(-5)).toBe("00:00");
  });

  it("word the step as the deck does", () => {
    expect(stepText({ ...plainDeck([]).deck, present: { slideNumbers: true, stepLabel: "{n} of {total}" } }, 2, 5)).toBe("2 of 5");
  });

  it("know the keys of the view", () => {
    expect(moveOfKey({ key: "ArrowRight", shiftKey: false })).toBe("right");
    expect(moveOfKey({ key: " ", shiftKey: true })).toBe("left");
    expect(moveOfKey({ key: "q", shiftKey: false })).toBeNull();
    // P is the pen, not "back a slide".
    expect(moveOfKey({ key: "p", shiftKey: false })).toBeNull();
    expect(moveOfKey({ key: "PageUp", shiftKey: false })).toBe("left");
  });
});

describe("the presenter's window", () => {
  const deck = deckOf(slide("a", { notes: "First" }), slide("b", { steps: 2 }));

  it("asks for the deck until it gets it, then shows it where the audience is", async () => {
    vi.useFakeTimers();
    const [mine, theirs] = memorySyncPair();
    const asked: string[] = [];
    theirs.subscribe((m) => asked.push(m.type));
    await render(<PresenterWindow sync={mine} />);
    expect(text(".ks-presenter")).toContain("Waiting for the show");
    await act(async () => void vi.advanceTimersByTime(3200));
    expect(asked.filter((t) => t === "hello").length).toBeGreaterThanOrEqual(2);
    theirs.post({ type: "deck", deck, images: {}, state: { indexh: 1, indexv: 0, indexf: 0 }, since: Date.now() });
    await act(async () => void (await Promise.resolve()));
    await act(async () => void vi.advanceTimersByTime(10));
    expect(fact("slide")).toBe("Slide 2 / 2");
    expect(fact("step")).toBe("Step 1 / 2");
  });

  it("follows the audience, and tells it where the presenter goes", async () => {
    const [mine, theirs] = memorySyncPair();
    const heard: PresentMessage[] = [];
    theirs.subscribe((m) => heard.push(m));
    await render(<PresenterWindow sync={mine} />);
    theirs.post({ type: "deck", deck, images: {}, state: { indexh: 0, indexv: 0 }, since: Date.now() });
    await act(async () => void (await new Promise((done) => setTimeout(done, 5))));
    expect(fact("slide")).toBe("Slide 1 / 2");
    theirs.post({ type: "state", state: { indexh: 1, indexv: 0 } });
    await act(async () => void (await new Promise((done) => setTimeout(done, 5))));
    expect(fact("slide")).toBe("Slide 2 / 2");
    await press("ArrowRight");
    await act(async () => void (await new Promise((done) => setTimeout(done, 5))));
    expect(fact("step")).toBe("Step 1 / 2");
    const last = [...heard].reverse().find((m) => m.type === "state");
    expect(last).toEqual({ type: "state", state: { indexh: 1, indexv: 0, indexf: 0, paused: false, white: false, overview: false } });
    await press("b");
    await act(async () => void (await new Promise((done) => setTimeout(done, 5))));
    expect([...heard].reverse().find((m) => m.type === "state")).toMatchObject({ state: { paused: true } });
  });

  it("goes back to waiting for a show when the presentation ends, and says it is closing", async () => {
    const [mine, theirs] = memorySyncPair();
    const heard: string[] = [];
    theirs.subscribe((m) => heard.push(m.type));
    await render(<PresenterWindow sync={mine} />);
    theirs.post({ type: "deck", deck, images: {}, state: { indexh: 0, indexv: 0 }, since: 1 });
    await act(async () => void (await new Promise((done) => setTimeout(done, 5))));
    theirs.post({ type: "bye" });
    await act(async () => void (await new Promise((done) => setTimeout(done, 5))));
    expect(text(".ks-presenter")).toContain("Waiting for the show");
    await act(async () => root.unmount());
    expect(heard).toContain("bye");
  });

  it("uses the addresses of the pictures the audience sent", async () => {
    const [mine, theirs] = memorySyncPair();
    const pictured = deckOf(slide("a", { elements: [{ type: "image", id: "i", x: 0, y: 0, w: 100, h: 100, src: "assets/p.png" } as never] }));
    await render(<PresenterWindow sync={mine} />);
    theirs.post({ type: "deck", deck: pictured, images: { "assets/p.png": "blob:sent" }, state: { indexh: 0, indexv: 0 }, since: 1 });
    await act(async () => void (await new Promise((done) => setTimeout(done, 5))));
    expect(host.querySelector('.ks-pv-now img.ks-image-pic')?.getAttribute("src")).toBe("blob:sent");
  });

  it("is a page for the address that says so", () => {
    expect(presenterOf("?presenter=abc123")).toBe("abc123");
    expect(presenterOf("?a=1&presenter=projects%2Ftalk.deck")).toBe("projects/talk.deck");
    expect(presenterOf("?presenter=")).toBeNull();
    expect(presenterOf("?deck=demo")).toBeNull();
    expect(presenterOf("")).toBeNull();
  });
});
