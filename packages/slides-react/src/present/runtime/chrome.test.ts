import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { attachChrome } from "./chrome.js";
import { SHOW_KEYS } from "./keys.js";

/** What reveal.js gives the tools, as far as they use it. */
function fakeReveal() {
  const slides = document.createElement("div");
  const state = { overview: false, vertical: false, paused: false, moving: false };
  const calls: string[] = [];
  const heard = new Map<string, Set<() => void>>();
  const past = (options?: { skipFragments?: boolean }) => (options?.skipFragments ? ":past the steps" : "");
  const reveal = {
    getSlidesElement: () => slides,
    getHorizontalSlides: () => [1, 2, 3],
    isOverview: () => state.overview,
    toggleOverview: (on?: boolean) => void (state.overview = on ?? !state.overview),
    hasVerticalSlides: () => state.vertical,
    slide: (h: number, v: number, f: number) => void calls.push(`slide:${h},${v},${f}`),
    left: (options?: object) => void calls.push(`left${past(options)}`),
    right: (options?: object) => void calls.push(`right${past(options)}`),
    up: (options?: object) => void calls.push(`up${past(options)}`),
    down: (options?: object) => void calls.push(`down${past(options)}`),
    next: (options?: object) => void calls.push(`next${past(options)}`),
    prev: (options?: object) => void calls.push(`prev${past(options)}`),
    isPaused: () => state.paused,
    togglePause(on = !state.paused) {
      if (on === state.paused) return;
      state.paused = on;
      heard.get(on ? "paused" : "resumed")?.forEach((run) => run());
    },
    isAutoSliding: () => state.moving,
    toggleAutoSlide: (on: boolean) => void (state.moving = on),
    on: (type: string, run: () => void) => void heard.set(type, (heard.get(type) ?? new Set()).add(run)),
    off: (type: string, run: () => void) => void heard.get(type)?.delete(run),
  };
  return { reveal, slides, state, calls };
}

/** Presses a key as the browser says it; returns whether the show took it. */
function press(key: string, init: KeyboardEventInit = {}): boolean {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  document.body.dispatchEvent(event);
  return event.defaultPrevented;
}

let stage: HTMLElement;
let host: HTMLElement;
/** What was started and not taken away again, so that one test's keys are not heard by the next. */
const started = new Set<{ destroy(): void }>();

beforeEach(() => {
  stage = document.createElement("div");
  host = document.createElement("div");
  stage.append(host);
  document.body.append(stage);
});

afterEach(() => {
  started.forEach((one) => one.destroy());
  started.clear();
  stage.remove();
  vi.useRealTimers();
});

const start = (options: Parameters<typeof attachChrome>[2] = {}) => {
  const fake = fakeReveal();
  const chrome = attachChrome(fake.reveal as never, host, options);
  started.add(chrome);
  return { ...fake, chrome };
};

describe("the keys", () => {
  it("are heard while the tools are there, and not after", () => {
    const { chrome, calls } = start();
    expect(press("ArrowRight")).toBe(true);
    chrome.destroy();
    expect(press("ArrowRight")).toBe(false);
    expect(calls).toEqual(["right"]);
    expect(host.children).toHaveLength(0);
  });

  it("leave alone what is not the talk's, and what is typed in a field", () => {
    const { calls } = start();
    expect([press("q"), press("Tab"), press("t"), press("ArrowRight", { ctrlKey: true })]).toEqual([false, false, false, false]);
    const field = document.createElement("input");
    stage.append(field);
    field.focus();
    expect(press("n")).toBe(false);
    expect(calls).toEqual([]);
  });

  it("take the keys that load a page again, so that they never end the show", () => {
    const { calls } = start({ onExit: () => {} });
    expect([press("F5"), press("r", { ctrlKey: true }), press("r", { metaKey: true })]).toEqual([true, true, true]);
    expect(calls).toEqual([]);
  });

  it("leave Ctrl R to the browser in the exported page, which is a page like any other", () => {
    start();
    expect([press("F5"), press("r", { ctrlKey: true })]).toEqual([true, false]);
  });

  it("make Space a step or a slide, and Shift Space the way back, closing the overview first", () => {
    const { calls, state } = start();
    press(" ");
    press(" ", { shiftKey: true });
    expect(calls).toEqual(["right", "left"]);
    state.overview = true;
    press(" ");
    expect(state.overview).toBe(false);
  });

  it("make a clicker's page keys and N and P the next slide and the last, never a backup slide", () => {
    const { calls } = start();
    for (const key of ["PageDown", "n", "PageUp", "p"]) press(key);
    expect(calls).toEqual(["right", "right", "left", "left"]);
  });

  it("make down and up go through the backup slides without going through steps, or next and last without any", () => {
    const { calls, state } = start();
    state.vertical = true;
    press("ArrowDown");
    press("ArrowUp");
    press("ArrowDown", { altKey: true });
    state.vertical = false;
    press("ArrowDown");
    press("ArrowUp");
    expect(calls).toEqual(["down:past the steps", "up:past the steps", "down", "next", "prev"]);
  });

  it("make Home and End the first and the last slide, as they begin, and Alt with an arrow goes past the steps", () => {
    const { calls } = start();
    for (const key of ["Home", "End"]) press(key);
    press("ArrowRight", { altKey: true });
    expect(calls).toEqual(["slide:0,0,-1", "slide:2,0,-1", "right:past the steps"]);
  });

  it("make Esc close what is open, one thing at a time, and leave when nothing is", () => {
    const onExit = vi.fn();
    const { chrome, state } = start({ onExit });
    chrome.hints(true);
    press("Escape");
    expect(host.querySelector(".ks-show-hints")).toBeNull();
    expect(onExit).not.toHaveBeenCalled();
    press("1");
    expect(host.querySelector(".ks-show-jump:not([hidden])")).not.toBeNull();
    press("Escape");
    expect(host.querySelector(".ks-show-jump:not([hidden])")).toBeNull();
    state.overview = true;
    press("Escape");
    expect(state.overview).toBe(false);
    expect(onExit).not.toHaveBeenCalled();
    // Held down it closes one thing and does not go on to end the show.
    press("Escape", { repeat: true });
    expect(onExit).not.toHaveBeenCalled();
    press("Escape");
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it("leave nothing on Esc when there is nowhere to go (the exported page)", () => {
    start();
    expect(() => press("Escape")).not.toThrow();
  });

  it("take the talk in hand when it moves on by itself, until A lets it go again", () => {
    const { state } = start();
    state.moving = true;
    press("ArrowRight");
    expect(state.moving).toBe(false);
    press("a");
    expect(state.moving).toBe(true);
    press("a");
    expect(state.moving).toBe(false);
  });
});

const box = () => host.querySelector<HTMLElement>(".ks-show-white");

describe("the black and the white screen", () => {
  it.each([
    { name: "black", keys: ["b", ".", "/", ":", "V"], up: (state: { paused: boolean }) => state.paused },
    { name: "white", keys: ["w", ",", "W"], up: () => box()?.hidden === false },
  ])("the $name one comes and goes with each of its keys, a clicker's among them", ({ keys, up }) => {
    const { state } = start();
    for (const key of keys) {
      press(key);
      expect(up(state), key).toBe(true);
      press(key);
      expect(up(state), key).toBe(false);
    }
    // Held down, it does not flicker.
    press(keys[0]!);
    press(keys[0]!, { repeat: true });
    expect(up(state)).toBe(true);
  });

  for (const screen of ["b", "w"]) {
    const name = screen === "b" ? "black" : "white";
    const blank = (state: { paused: boolean }) => state.paused || box()?.hidden === false;

    it(`under the ${name} one, next, back, Space, Enter, the page keys, Esc and the overview bring the slide back, and do nothing else that time`, () => {
      const onExit = vi.fn();
      const { state, calls } = start({ onExit });
      for (const key of ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", " ", "Enter", "PageDown", "PageUp", "Home", "End", "n", "Escape", "o"]) {
        press(screen);
        expect(blank(state), key).toBe(true);
        expect(press(key), key).toBe(true);
        expect(blank(state), key).toBe(false);
        // Held down, the same key does not go on to move the slides.
        press(key, { repeat: true });
        expect([calls, state.overview], key).toEqual([[], false]);
      }
      expect(onExit).not.toHaveBeenCalled();
      press("ArrowRight");
      expect(calls).toEqual(["right"]);
    });

    it(`the ${name} one gives way to the other, and the tools stay in reach over it`, () => {
      const { state } = start({ toolbar: true });
      const pressed = (id: string) => host.querySelector(`[data-tool="${id}"]`)?.getAttribute("aria-pressed");
      press(screen);
      expect(host.classList.contains("is-blank")).toBe(true);
      expect(pressed(name)).toBe("true");
      press(screen === "b" ? "w" : "b");
      expect([state.paused, box()?.hidden]).toEqual(screen === "b" ? [false, false] : [true, true]);
      expect(pressed(name)).toBe("false");
      host.querySelector<HTMLButtonElement>('[data-tool="next"]')?.click();
      expect(blank(state)).toBe(false);
      expect(host.classList.contains("is-blank")).toBe(false);
    });

    it(`a slide asked for by its number comes out from under the ${name} one`, () => {
      const { state, calls } = start({ locate: () => [4, 0] });
      press(screen);
      press("5");
      expect(blank(state)).toBe(true);
      press("Enter");
      expect(calls).toEqual(["slide:4,0,-1"]);
      expect(blank(state)).toBe(false);
    });
  }

  it("a click on the white one brings the slide back and is not a click on the slide", () => {
    const { chrome } = start();
    const clicked = vi.fn();
    stage.addEventListener("click", clicked);
    chrome.white(true);
    box()?.click();
    expect(box()?.hidden).toBe(true);
    expect(clicked).not.toHaveBeenCalled();
  });

  it("the keys reach them before anything that is open under them", () => {
    const { state } = start();
    const under = vi.fn();
    window.addEventListener("keydown", under, true);
    press("b");
    under.mockClear();
    press("Escape");
    window.removeEventListener("keydown", under, true);
    expect(state.paused).toBe(false);
    expect(under).not.toHaveBeenCalled();
  });

  it("nothing moves on by itself under the white one, and it goes on when the slide is back", () => {
    const { chrome, state } = start();
    state.moving = true;
    chrome.white(true);
    expect(state.moving).toBe(false);
    chrome.white(false);
    expect(state.moving).toBe(true);
  });

  it("the white one is told of when it comes and when it goes, once each", () => {
    const onWhite = vi.fn();
    const { chrome } = start({ onWhite });
    chrome.white(true);
    chrome.white(true);
    press("b");
    chrome.white(false);
    expect(onWhite.mock.calls).toEqual([[true], [false]]);
  });

  it("are both put away by what the presenter's window asks", () => {
    const { chrome, state } = start();
    expect(chrome.uncover()).toBe(false);
    press("b");
    expect(chrome.uncover()).toBe(true);
    press("w");
    expect(chrome.uncover()).toBe(true);
    expect([state.paused, box()?.hidden]).toEqual([false, true]);
  });
});

describe("the extra keys and buttons of the app's show", () => {
  it("add their keys, take P from 'back a slide', and list themselves", () => {
    const pen = vi.fn();
    const clear = vi.fn();
    const { calls, chrome } = start({ extras: { keys: { pen, erase: clear } } });
    press("p");
    press("E");
    press("PageUp");
    expect(pen).toHaveBeenCalledTimes(1);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(["left"]);
    chrome.hints(true);
    expect(host.querySelector(".ks-show-hints")?.textContent).toContain("Highlighter");
  });

  it("add toolbar buttons that show pressed, and give Esc to what they have open first", () => {
    const run = vi.fn();
    const escape = vi.fn(() => true);
    const onExit = vi.fn();
    const { chrome } = start({ toolbar: true, onExit, extras: { tools: [["pen", "✎", "Pen", "P", run]], escape } });
    host.querySelector<HTMLButtonElement>('[data-tool="pen"]')?.click();
    expect(run).toHaveBeenCalledTimes(1);
    chrome.setPressed("pen", true);
    expect(host.querySelector('[data-tool="pen"]')?.getAttribute("aria-pressed")).toBe("true");
    press("Escape");
    expect(onExit).not.toHaveBeenCalled();
    escape.mockReturnValue(false);
    press("Escape");
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});

describe("going to a slide by its number", () => {
  it("shows what is typed, and Enter goes to the slide", () => {
    const locate = vi.fn((n: number): [number, number] | null => (n === 12 ? [4, 1] : null));
    const { calls } = start({ locate });
    press("1");
    press("2");
    expect(host.querySelector(".ks-show-jump")?.textContent).toContain("12");
    press("Enter");
    expect(locate).toHaveBeenCalledWith(12);
    expect(calls).toEqual(["slide:4,1,-1"]);
    expect(host.querySelector(".ks-show-jump:not([hidden])")).toBeNull();
  });

  it("takes the numpad's digits, and ignores a number there is no slide for", () => {
    const { calls } = start({ locate: () => null });
    press("7");
    press("Enter");
    expect(calls).toEqual([]);
  });

  it("forgets the number when it is not finished", () => {
    vi.useFakeTimers();
    start();
    press("5");
    expect(host.querySelector(".ks-show-jump:not([hidden])")).not.toBeNull();
    vi.advanceTimersByTime(5000);
    expect(host.querySelector(".ks-show-jump:not([hidden])")).toBeNull();
  });

  it("keeps at most four digits", () => {
    start();
    for (let i = 0; i < 7; i++) press("1");
    expect(host.querySelector(".ks-show-jump")?.textContent).toContain("1111");
    expect(host.querySelector(".ks-show-jump")?.textContent).not.toContain("11111");
  });

  it("closes the overview when it goes to a slide", () => {
    const { state } = start({ locate: () => [0, 0] });
    state.overview = true;
    press("1");
    press("Enter");
    expect(state.overview).toBe(false);
  });
});

describe("the laser pointer", () => {
  it("is a red dot at the pointer while it is on, and the stage says so", () => {
    const { chrome } = start();
    press("l");
    expect(stage.classList.contains("ks-show-laser-on")).toBe(true);
    const dot = host.querySelector<HTMLElement>(".ks-show-laser");
    expect(dot?.hidden).toBe(true);
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 30, clientY: 40 }));
    expect(dot?.hidden).toBe(false);
    expect(dot?.style.transform).toBe("translate(30px, 40px)");
    expect(chrome.laser(false)).toBe(false);
    expect(stage.classList.contains("ks-show-laser-on")).toBe(false);
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 1, clientY: 1 }));
    expect(dot?.style.transform).toBe("translate(30px, 40px)");
  });

  it("stops following the pointer when the tools are taken away", () => {
    const { chrome } = start();
    press("l");
    chrome.destroy();
    expect(stage.classList.contains("ks-show-laser-on")).toBe(false);
    expect(host.querySelector(".ks-show-laser")).toBeNull();
  });
});

describe("the list of keys", () => {
  it("lists the keys of the presentation, with S and Esc only where they do something", () => {
    const plain = start();
    plain.chrome.hints(true);
    const words = host.querySelector(".ks-show-hints")?.textContent ?? "";
    expect(words).toContain("Laser pointer");
    expect(words).not.toContain("Presenter view");
    expect(words).not.toContain("leave");
    plain.chrome.destroy();
    const full = start({ onPresenter: () => {}, onExit: () => {} });
    full.chrome.hints(true);
    expect(host.querySelector(".ks-show-hints")?.textContent).toContain("Presenter view");
    expect(host.querySelector(".ks-show-hints")?.textContent).toContain("leave");
  });

  it("is the list the editor's help reads too: each row of SHOW_KEYS is in the show's list, in its words", () => {
    const { chrome } = start();
    chrome.hints(true);
    const shown = [...host.querySelectorAll(".ks-show-hints-list > *")].map((node) => node.textContent);
    for (const [keys, what] of SHOW_KEYS) {
      expect(shown, keys).toContain(keys);
      expect(shown, what).toContain(what);
    }
  });

  it("opens and closes with the question mark, and by a click", () => {
    const { chrome } = start();
    expect(chrome.hints()).toBe(true);
    expect(chrome.hints()).toBe(false);
    chrome.hints(true);
    host.querySelector<HTMLElement>(".ks-show-hints")?.click();
    expect(host.querySelector(".ks-show-hints")).toBeNull();
  });

  it("shows no line of keys at the start: the list is behind the question mark and the toolbar", () => {
    vi.useFakeTimers();
    start({ toolbar: true });
    expect(host.querySelector(".ks-show-hintbar")).toBeNull();
    vi.advanceTimersByTime(10000);
    expect(host.querySelector(".ks-show-hintbar")).toBeNull();
  });
});

describe("the toolbar", () => {
  const tool = (id: string) => host.querySelector<HTMLButtonElement>(`[data-tool="${id}"]`);

  it("is not there unless asked for (the exported page has none)", () => {
    start();
    expect(host.querySelector(".ks-show-toolbar")).toBeNull();
  });

  it("shows when the mouse nears the bottom edge, goes when it rests, and never for a finger", () => {
    vi.useFakeTimers();
    start({ toolbar: true });
    const bottom = window.innerHeight - 20;
    expect(stage.classList.contains("is-pointing")).toBe(false);
    // Moving over the slide, away from the bottom edge, leaves the slide bare.
    window.dispatchEvent(new MouseEvent("pointermove", { clientY: 100 }));
    expect(stage.classList.contains("is-pointing")).toBe(false);
    vi.advanceTimersByTime(300);
    window.dispatchEvent(new MouseEvent("pointermove", { clientY: bottom }));
    expect(stage.classList.contains("is-pointing")).toBe(true);
    vi.advanceTimersByTime(2600);
    expect(stage.classList.contains("is-pointing")).toBe(false);
    const touch = new MouseEvent("pointermove", { clientY: bottom });
    Object.defineProperty(touch, "pointerType", { value: "touch" });
    window.dispatchEvent(touch);
    expect(stage.classList.contains("is-pointing")).toBe(false);
  });

  it("shows when the mouse glides to the bottom edge right after it moved over the slide (inside the throttle)", () => {
    vi.useFakeTimers();
    start({ toolbar: true });
    window.dispatchEvent(new MouseEvent("pointermove", { clientY: 100 }));
    vi.advanceTimersByTime(50);
    window.dispatchEvent(new MouseEvent("pointermove", { clientY: window.innerHeight - 20 }));
    expect(stage.classList.contains("is-pointing")).toBe(true);
    // And it still goes when the pointer rests.
    vi.advanceTimersByTime(2600);
    expect(stage.classList.contains("is-pointing")).toBe(false);
    expect(stage.classList.contains("is-active")).toBe(false);
  });

  it("reaches further up from the bottom edge on a large screen, so the toolbar is as easy to find on 4K as on 1080p", () => {
    vi.useFakeTimers();
    const was = window.innerHeight;
    const height = (value: number) => Object.defineProperty(window, "innerHeight", { value, configurable: true });
    try {
      start({ toolbar: true });
      // 150 px from the bottom is out of reach on a screen 1080 px high (the edge is 96 px) ...
      height(1080);
      window.dispatchEvent(new MouseEvent("pointermove", { clientY: 1080 - 150 }));
      expect(stage.classList.contains("is-pointing")).toBe(false);
      vi.advanceTimersByTime(2600);
      // ... and in reach on one 2160 px high (8% of its height is 173 px).
      height(2160);
      window.dispatchEvent(new MouseEvent("pointermove", { clientY: 2160 - 150 }));
      expect(stage.classList.contains("is-pointing")).toBe(true);
    } finally {
      height(was);
    }
  });

  it("hands out the full screen, so the presenter's toolbar can ask for it", () => {
    const fullscreen = vi.fn();
    const { chrome } = start({ toolbar: true, fullscreen });
    chrome.fullscreen();
    expect(fullscreen).toHaveBeenCalledTimes(1);
  });

  it("has a button for each key, with a tooltip that names the key", () => {
    start({ toolbar: true, onPresenter: () => {}, onExit: () => {}, screens: { list: async () => [], swap: () => {}, moveTo: () => {} } });
    const titles = [...host.querySelectorAll<HTMLButtonElement>(".ks-show-tool")].map((b) => [b.dataset.tool, b.title]);
    expect(titles).toEqual([
      ["previous", "Previous slide (←)"],
      ["next", "Next slide (→)"],
      ["overview", "Overview of all the slides (O)"],
      ["laser", "Laser pointer (L)"],
      ["black", "Black screen (B)"],
      ["white", "White screen (W)"],
      ["presenter", "Presenter view (S)"],
      ["screen", "Screen to show on"],
      ["fullscreen", "Full screen (F)"],
      ["keys", "All keys (?)"],
      ["end", "End the show (Esc)"],
    ]);
    for (const button of host.querySelectorAll<HTMLButtonElement>(".ks-show-tool")) {
      expect(button.getAttribute("aria-label")).toBeTruthy();
      expect(button.tabIndex).toBe(-1);
    }
  });

  it("has no presenter, screen or end button where those do nothing", () => {
    start({ toolbar: true });
    for (const id of ["presenter", "screen", "end"]) expect(tool(id)).toBeNull();
  });

  it("does with each button what its key does", () => {
    const fullscreen = vi.fn();
    const onPresenter = vi.fn();
    const onExit = vi.fn();
    const { calls, state, chrome } = start({ toolbar: true, fullscreen, onPresenter, onExit });
    tool("next")?.click();
    press("PageDown");
    tool("previous")?.click();
    press("PageUp");
    expect(calls).toEqual(["right", "right", "left", "left"]);
    tool("overview")?.click();
    expect(state.overview).toBe(true);
    tool("overview")?.click();
    expect(state.overview).toBe(false);
    tool("black")?.click();
    expect(state.paused).toBe(true);
    press("/");
    expect(state.paused).toBe(false);
    tool("laser")?.click();
    expect(stage.classList.contains("ks-show-laser-on")).toBe(true);
    expect(tool("laser")?.getAttribute("aria-pressed")).toBe("true");
    press("l");
    expect(stage.classList.contains("ks-show-laser-on")).toBe(false);
    expect(tool("laser")?.getAttribute("aria-pressed")).toBe("false");
    tool("presenter")?.click();
    press("s");
    expect(onPresenter).toHaveBeenCalledTimes(2);
    tool("fullscreen")?.click();
    press("f");
    expect(fullscreen).toHaveBeenCalledTimes(2);
    tool("keys")?.click();
    expect(host.querySelector(".ks-show-hints")).not.toBeNull();
    expect(chrome.hints(false)).toBe(false);
    tool("end")?.click();
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it("stays out of the keys' way: a press does not take the focus, and a click does not reach the slide", () => {
    start({ toolbar: true });
    const press = new MouseEvent("mousedown", { cancelable: true, bubbles: true });
    tool("next")?.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    expect(tool("next")?.tabIndex).toBe(-1);
  });

  it("opens a menu of the screens: swap, each screen with the current one marked, identify", async () => {
    const screens = {
      list: async () => [
        { label: "Built-in", primary: true, current: false },
        { label: "Projector", primary: false, current: true },
      ],
      swap: vi.fn(),
      moveTo: vi.fn(),
      identify: vi.fn(),
    };
    start({ toolbar: true, screens });
    tool("screen")?.click();
    await vi.waitFor(() => expect(host.querySelector(".ks-show-menu")).not.toBeNull());
    const rows = [...host.querySelectorAll<HTMLElement>(".ks-show-menu-item")];
    expect(rows.map((row) => row.textContent)).toEqual(["Swap screens", "1. Built-in (main)", "2. Projector", "Identify screens"]);
    expect(rows[2]?.getAttribute("aria-checked")).toBe("true");
    rows[1]?.click();
    expect(screens.moveTo).toHaveBeenCalledWith("Built-in");
    expect(host.querySelector(".ks-show-menu")).toBeNull();
    tool("screen")?.click();
    await vi.waitFor(() => expect(host.querySelector(".ks-show-menu")).not.toBeNull());
    host.querySelectorAll<HTMLElement>(".ks-show-menu-item")[0]?.click();
    expect(screens.swap).toHaveBeenCalledTimes(1);
  });

  it("puts the menu away with Esc before it leaves the show, and says when there is one screen", async () => {
    const onExit = vi.fn();
    start({ toolbar: true, onExit, screens: { list: async () => [{ label: "Only", primary: true, current: true }], swap: () => {}, moveTo: () => {} } });
    tool("screen")?.click();
    await vi.waitFor(() => expect(host.querySelector(".ks-show-menu-note")).not.toBeNull());
    press("Escape");
    expect(host.querySelector(".ks-show-menu")).toBeNull();
    expect(onExit).not.toHaveBeenCalled();
  });

  it("does not put a screen menu on a toolbar that was taken away while the list was on its way", async () => {
    let arrive: (value: { label: string }[]) => void = () => {};
    const list = () => new Promise<{ label: string }[]>((resolve) => (arrive = resolve));
    const { chrome } = start({ toolbar: true, screens: { list, swap: () => {}, moveTo: () => {} } });
    const bar = host.querySelector<HTMLElement>(".ks-show-toolbar");
    tool("screen")?.click();
    chrome.destroy();
    arrive([{ label: "A" }, { label: "B" }]);
    await Promise.resolve();
    await Promise.resolve();
    expect(bar?.querySelector(".ks-show-menu")).toBeNull();
  });

  it("is taken away with the tools", () => {
    const { chrome } = start({ toolbar: true });
    chrome.destroy();
    expect(host.querySelector(".ks-show-toolbar")).toBeNull();
  });
});

describe("a click on a picture", () => {
  function picture(alt = "A blue box"): HTMLImageElement {
    const image = document.createElement("img");
    image.className = "ks-image-pic";
    image.alt = alt;
    image.src = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
    return image;
  }

  const lightbox = () => host.querySelector<HTMLElement>(".ks-show-lightbox");

  it("opens it large, and a second click closes it", () => {
    const { slides } = start();
    const image = picture();
    slides.append(image);
    image.click();
    expect(lightbox()?.getAttribute("aria-label")).toBe("A blue box");
    expect(lightbox()?.querySelector("img")?.getAttribute("src")).toBe(image.getAttribute("src"));
    lightbox()?.click();
    expect(lightbox()).toBeNull();
  });

  it("keeps the crop of the slide", () => {
    const { slides } = start();
    const image = picture();
    image.style.width = "200%";
    image.style.left = "-100%";
    slides.append(image);
    image.click();
    const shown = lightbox()?.querySelector("img");
    expect([shown?.style.width, shown?.style.left]).toEqual(["200%", "-100%"]);
  });

  it("closes with Esc before Esc leaves the show", () => {
    const onExit = vi.fn();
    const { slides } = start({ onExit });
    const image = picture();
    slides.append(image);
    image.click();
    press("Escape");
    expect(lightbox()).toBeNull();
    expect(onExit).not.toHaveBeenCalled();
  });

  it("opens nothing when turned off, in the overview, or on a linked picture", () => {
    const off = start({ zoomPictures: false });
    const plain = picture();
    off.slides.append(plain);
    plain.click();
    expect(lightbox()).toBeNull();
    off.chrome.destroy();

    const { slides, state } = start();
    const image = picture();
    const link = document.createElement("div");
    link.dataset.href = "https://example.com";
    link.append(picture());
    slides.append(image, link);
    link.querySelector("img")?.click();
    expect(lightbox()).toBeNull();
    state.overview = true;
    image.click();
    expect(lightbox()).toBeNull();
  });
});

describe("the arrows", () => {
  it("show while the pointer moves and go when it rests", () => {
    vi.useFakeTimers();
    start();
    expect(stage.classList.contains("is-active")).toBe(false);
    window.dispatchEvent(new MouseEvent("pointermove"));
    expect(stage.classList.contains("is-active")).toBe(true);
    vi.advanceTimersByTime(2600);
    expect(stage.classList.contains("is-active")).toBe(false);
  });
});
