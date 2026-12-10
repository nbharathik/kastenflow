import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SHOW_KEYS, attachChrome } from "./chrome.js";

/** What reveal.js gives the tools, as far as they use it. */
function fakeReveal() {
  const bindings = new Map<number, (event: Partial<KeyboardEvent>) => void>();
  const slides = document.createElement("div");
  const state = { overview: false, vertical: false };
  const calls: string[] = [];
  const reveal = {
    addKeyBinding: (code: number, run: (event: Partial<KeyboardEvent>) => void) => void bindings.set(code, run),
    removeKeyBinding: (code: number) => void bindings.delete(code),
    getSlidesElement: () => slides,
    isOverview: () => state.overview,
    toggleOverview: (on?: boolean) => void (state.overview = on ?? !state.overview),
    hasVerticalSlides: () => state.vertical,
    slide: (h: number, v: number) => void calls.push(`slide:${h},${v}`),
    left: () => void calls.push("left"),
    right: () => void calls.push("right"),
    up: (options?: unknown) => void calls.push(`up:${JSON.stringify(options)}`),
    down: (options?: unknown) => void calls.push(`down:${JSON.stringify(options)}`),
    next: (options?: unknown) => void calls.push(`next:${JSON.stringify(options)}`),
    prev: (options?: unknown) => void calls.push(`prev:${JSON.stringify(options)}`),
    togglePause: () => void calls.push("pause"),
  };
  return { reveal, bindings, slides, state, calls, press: (code: number, event: Partial<KeyboardEvent> = {}) => bindings.get(code)?.({ keyCode: code, shiftKey: false, altKey: false, ...event }) };
}

let stage: HTMLElement;
let host: HTMLElement;

beforeEach(() => {
  stage = document.createElement("div");
  host = document.createElement("div");
  stage.append(host);
  document.body.append(stage);
});

afterEach(() => {
  stage.remove();
  vi.useRealTimers();
});

const start = (options: Parameters<typeof attachChrome>[2] = {}) => {
  const fake = fakeReveal();
  const chrome = attachChrome(fake.reveal as never, host, options);
  return { ...fake, chrome };
};

describe("the keys", () => {
  it("bind and unbind cleanly", () => {
    const { bindings, chrome } = start();
    expect([...bindings.keys()].sort((a, b) => a - b)).toEqual([13, 27, 32, 33, 34, 38, 40, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 63, 70, 76, 78, 80, 83, 87, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 116, 191]);
    chrome.destroy();
    expect(bindings.size).toBe(0);
    expect(host.children).toHaveLength(0);
  });

  it("take F5 without moving, so that it never reloads the page the show is in", () => {
    const { press, calls } = start();
    press(116);
    expect(calls).toEqual([]);
  });

  it("make Space a step or a slide, and Shift Space the way back, closing the overview first", () => {
    const { press, calls, state } = start();
    press(32);
    press(32, { shiftKey: true });
    expect(calls).toEqual(["right", "left"]);
    state.overview = true;
    press(32);
    expect(state.overview).toBe(false);
  });

  it("make a clicker's page keys and N and P the next slide and the last, never a backup slide", () => {
    const { press, calls } = start();
    for (const code of [34, 78]) press(code);
    for (const code of [33, 80]) press(code);
    expect(calls).toEqual(["right", "right", "left", "left"]);
  });

  it("make down and up go through the backup slides without going through steps, or next and last without any", () => {
    const { press, calls, state } = start();
    state.vertical = true;
    press(40);
    press(38);
    press(40, { altKey: true });
    state.vertical = false;
    press(40);
    press(38);
    expect(calls).toEqual(['down:{"skipFragments":true}', 'up:{"skipFragments":true}', 'down:{"skipFragments":false}', 'next:{"skipFragments":false}', 'prev:{"skipFragments":false}']);
  });

  it("make Esc close what is open, one thing at a time, and leave when nothing is", () => {
    const onExit = vi.fn();
    const { press, chrome, state } = start({ onExit });
    chrome.hints(true);
    press(27);
    expect(host.querySelector(".ks-show-hints")).toBeNull();
    expect(onExit).not.toHaveBeenCalled();
    press(49);
    expect(host.querySelector(".ks-show-jump:not([hidden])")).not.toBeNull();
    press(27);
    expect(host.querySelector(".ks-show-jump:not([hidden])")).toBeNull();
    state.overview = true;
    press(27);
    expect(state.overview).toBe(false);
    expect(onExit).not.toHaveBeenCalled();
    press(27);
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it("leave nothing on Esc when there is nowhere to go (the exported page)", () => {
    const { press } = start();
    expect(() => press(27)).not.toThrow();
  });

  it("make the slash a black screen and its Shift the list of keys", () => {
    const { press, calls } = start();
    press(191);
    expect(calls).toEqual(["pause"]);
    press(191, { shiftKey: true });
    expect(host.querySelector(".ks-show-hints")).not.toBeNull();
  });
});

describe("the white screen", () => {
  it("comes with W, goes with W or Esc, and takes the black screen away when it comes", () => {
    const { press, chrome, calls, reveal } = start();
    const box = () => host.querySelector<HTMLElement>(".ks-show-white");
    expect(box()?.hidden).toBe(true);
    press(87);
    expect(box()?.hidden).toBe(false);
    press(87);
    expect(box()?.hidden).toBe(true);
    // A black screen that is up is put away as the white one comes.
    Object.assign(reveal, { isPaused: () => true });
    chrome.white(true);
    expect(calls).toEqual(["pause"]);
    press(27);
    expect(box()?.hidden).toBe(true);
  });

  it("goes when the black screen comes", () => {
    const { chrome, reveal } = start();
    const listeners = new Map<string, () => void>();
    Object.assign(reveal, { on: (type: string, run: () => void) => void listeners.set(type, run) });
    chrome.destroy();
    const again = attachChrome(reveal as never, host, {});
    again.white(true);
    listeners.get("paused")?.();
    expect(host.querySelector<HTMLElement>(".ks-show-white")?.hidden).toBe(true);
  });
});

describe("the extra keys and buttons of the app's show", () => {
  it("add their keys, take P from 'back a slide', and list themselves", () => {
    const pen = vi.fn();
    const clear = vi.fn();
    const { bindings, press, calls, chrome } = start({ extras: { keys: [[[80], pen], [[69], clear]] } });
    press(80);
    press(69);
    press(33);
    expect(pen).toHaveBeenCalledTimes(1);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(["left"]);
    expect(bindings.has(80)).toBe(true);
    chrome.hints(true);
    expect(host.querySelector(".ks-show-hints")?.textContent).toContain("Highlighter");
    chrome.destroy();
    expect(bindings.size).toBe(0);
  });

  it("add toolbar buttons that show pressed, and give Esc to what they have open first", () => {
    const run = vi.fn();
    const escape = vi.fn(() => true);
    const onExit = vi.fn();
    const { chrome, press } = start({ toolbar: true, onExit, extras: { tools: [["pen", "✎", "Pen", "P", run]], escape } });
    host.querySelector<HTMLButtonElement>('[data-tool="pen"]')?.click();
    expect(run).toHaveBeenCalledTimes(1);
    chrome.setPressed("pen", true);
    expect(host.querySelector('[data-tool="pen"]')?.getAttribute("aria-pressed")).toBe("true");
    press(27);
    expect(onExit).not.toHaveBeenCalled();
    escape.mockReturnValue(false);
    press(27);
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});

describe("going to a slide by its number", () => {
  it("shows what is typed, and Enter goes to the slide", () => {
    const locate = vi.fn((n: number): [number, number] | null => (n === 12 ? [4, 1] : null));
    const { press, calls } = start({ locate });
    press(49);
    press(50);
    expect(host.querySelector(".ks-show-jump")?.textContent).toContain("12");
    press(13);
    expect(locate).toHaveBeenCalledWith(12);
    expect(calls).toEqual(["slide:4,1"]);
    expect(host.querySelector(".ks-show-jump:not([hidden])")).toBeNull();
  });

  it("takes the numpad's digits, and ignores a number there is no slide for", () => {
    const { press, calls } = start({ locate: () => null });
    press(103);
    press(13);
    expect(calls).toEqual([]);
  });

  it("forgets the number when it is not finished", () => {
    vi.useFakeTimers();
    const { press } = start();
    press(53);
    expect(host.querySelector(".ks-show-jump:not([hidden])")).not.toBeNull();
    vi.advanceTimersByTime(5000);
    expect(host.querySelector(".ks-show-jump:not([hidden])")).toBeNull();
  });

  it("keeps at most four digits", () => {
    const { press } = start();
    for (let i = 0; i < 7; i++) press(49);
    expect(host.querySelector(".ks-show-jump")?.textContent).toContain("1111");
    expect(host.querySelector(".ks-show-jump")?.textContent).not.toContain("11111");
  });

  it("closes the overview when it goes to a slide", () => {
    const { press, state } = start({ locate: () => [0, 0] });
    state.overview = true;
    press(49);
    press(13);
    expect(state.overview).toBe(false);
  });
});

describe("the laser pointer", () => {
  it("is a red dot at the pointer while it is on, and the stage says so", () => {
    const { press, chrome } = start();
    press(76);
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
    const { press, chrome } = start();
    press(76);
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
    const { press, calls, state, chrome } = start({ toolbar: true, fullscreen, onPresenter, onExit });
    tool("next")?.click();
    press(34);
    tool("previous")?.click();
    press(33);
    expect(calls).toEqual(["right", "right", "left", "left"]);
    tool("overview")?.click();
    expect(state.overview).toBe(true);
    tool("overview")?.click();
    expect(state.overview).toBe(false);
    calls.length = 0;
    tool("black")?.click();
    press(191);
    expect(calls).toEqual(["pause", "pause"]);
    tool("laser")?.click();
    expect(stage.classList.contains("ks-show-laser-on")).toBe(true);
    expect(tool("laser")?.getAttribute("aria-pressed")).toBe("true");
    press(76);
    expect(stage.classList.contains("ks-show-laser-on")).toBe(false);
    expect(tool("laser")?.getAttribute("aria-pressed")).toBe("false");
    tool("presenter")?.click();
    press(83);
    expect(onPresenter).toHaveBeenCalledTimes(2);
    tool("fullscreen")?.click();
    press(70);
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
    const { press } = start({ toolbar: true, onExit, screens: { list: async () => [{ label: "Only", primary: true, current: true }], swap: () => {}, moveTo: () => {} } });
    tool("screen")?.click();
    await vi.waitFor(() => expect(host.querySelector(".ks-show-menu-note")).not.toBeNull());
    press(27);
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
    const { slides, press } = start({ onExit });
    const image = picture();
    slides.append(image);
    image.click();
    press(27);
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
