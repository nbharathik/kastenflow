import type { Deck, Slide } from "@kasten-slides/wasm";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { plainDeck } from "../render/testing/decks.ts";
import { planOf } from "./plan.ts";
import { PresenterToolbar, type PresenterToolbarProps } from "./PresenterToolbar.tsx";
import { stopwatchFrom } from "./stopwatch.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const slide = (id: string): Slide => ({ id, layout: "blank", elements: [] });
const deck: Deck = { ...plainDeck([]).deck, slides: [slide("a"), slide("b"), slide("c")] };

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
});

function props(extra: Partial<PresenterToolbarProps> = {}): PresenterToolbarProps {
  return {
    plan: planOf(deck),
    position: { h: 0, v: 0, f: -1 },
    paused: false,
    white: false,
    watch: stopwatchFrom(0),
    initial: { loop: false, auto: 0 },
    onGo: vi.fn(),
    onToggleTimer: vi.fn(),
    onResetTimer: vi.fn(),
    onResize: vi.fn(),
    ...extra,
  };
}
const render = (p: PresenterToolbarProps) => act(async () => root.render(<PresenterToolbar {...p} />));
const click = (el: Element | null | undefined) => act(async () => void (el as HTMLElement | null | undefined)?.click());
const button = (text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
const key = (el: Element | null | undefined, k: string) => act(async () => void el?.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })));

describe("the presenter's toolbar", () => {
  it("is one toolbar of groups, closed until one is opened", async () => {
    await render(props({ onLook: vi.fn(), onSwapScreens: vi.fn() }));
    const bar = host.querySelector('[role="toolbar"]');
    expect(bar?.getAttribute("aria-label")).toBe("Presenter tools");
    expect([...host.querySelectorAll(".ks-pt-group > button")].map((b) => b.textContent)).toEqual(["Display", "Presenter view", "Timer", "Go to", "Options"]);
    expect(host.querySelector(".ks-pt-popup")).toBeNull();
  });

  it("opens a group on a click, and Escape closes it and gives the focus back", async () => {
    await render(props({ onLook: vi.fn() }));
    const opener = button("Display");
    await click(opener);
    expect(opener?.getAttribute("aria-expanded")).toBe("true");
    expect(host.querySelector(".ks-pt-popup")).not.toBeNull();
    await key(host.querySelector(".ks-pt-popup button"), "Escape");
    expect(host.querySelector(".ks-pt-popup")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("keeps its keys from moving the talk, and moves between items with the arrows", async () => {
    await render(props({ onLook: vi.fn() }));
    await click(button("Display"));
    const items = [...host.querySelectorAll<HTMLElement>('.ks-pt-popup [role^="menuitem"]')];
    expect(document.activeElement).toBe(items[0]);
    const seen = vi.fn();
    window.addEventListener("keydown", seen);
    await key(items[0], "ArrowDown");
    window.removeEventListener("keydown", seen);
    expect(seen).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(items[1]);
  });

  it("keeps Escape, the arrows and Space of an open list from the window's keys (which move and end the talk), and still closes the list", async () => {
    await render(props({ onLook: vi.fn() }));
    const opener = button("Display");
    await click(opener);
    const seen = vi.fn();
    window.addEventListener("keydown", seen);
    try {
      const items = [...host.querySelectorAll<HTMLElement>('.ks-pt-popup [role^="menuitem"]')];
      for (const name of ["ArrowDown", "ArrowUp", " ", "ArrowRight", "ArrowLeft", "PageDown", "Enter"]) await key(items[0], name);
      // The button that opened the list is inside it too.
      await key(opener, "ArrowDown");
      await key(items[0], "Escape");
    } finally {
      window.removeEventListener("keydown", seen);
    }
    expect(seen).not.toHaveBeenCalled();
    expect(host.querySelector(".ks-pt-popup")).toBeNull();
    expect(document.activeElement).toBe(opener);
    // The list is closed and its button has the focus: the keys, and a clicker's, are the talk's again.
    window.addEventListener("keydown", seen);
    for (const name of ["PageDown", "ArrowRight", "b"]) await key(opener, name);
    window.removeEventListener("keydown", seen);
    expect(seen).toHaveBeenCalledTimes(3);
  });

  it("asks the show for full screen, and the black and the white screen, for this showing", async () => {
    const onLook = vi.fn();
    const onGo = vi.fn();
    await render(props({ onLook, onGo }));
    await click(button("Display"));
    await click(button("Full screen"));
    expect(onLook).toHaveBeenCalledWith({ fullscreen: true });
    await click(button("Display"));
    await click(button("Black screen"));
    expect(onGo).toHaveBeenCalledWith({ h: 0, v: 0, f: -1 }, true);
    await click(button("Display"));
    await click(button("White screen"));
    expect(onLook).toHaveBeenCalledWith({ white: true });
  });

  it("ticks the white screen while the show has it up, whoever asked for it, and drops the tick when the black screen takes its place", async () => {
    const onLook = vi.fn();
    await render(props({ onLook, white: true }));
    // A ticked item reads "✓White screen".
    const row = (name: string) => [...host.querySelectorAll<HTMLElement>(".ks-pt-popup [role^='menuitem']")].find((b) => b.textContent?.includes(name));
    await click(button("Display"));
    expect(row("White screen")?.getAttribute("aria-checked")).toBe("true");
    await click(row("White screen"));
    expect(onLook).toHaveBeenLastCalledWith({ white: false });
    // The show puts the black screen up, and with it the white one goes.
    await render(props({ onLook, paused: true }));
    await click(button("Display"));
    expect(row("White screen")?.getAttribute("aria-checked")).toBe("false");
    expect(row("Black screen")?.getAttribute("aria-checked")).toBe("true");
    await click(row("White screen"));
    expect(onLook).toHaveBeenLastCalledWith({ white: true });
  });

  it("has no full screen or look options where it cannot reach the show", async () => {
    await render(props());
    expect([...host.querySelectorAll(".ks-pt-group > button")].map((b) => b.textContent)).toEqual(["Display", "Presenter view", "Timer", "Go to"]);
    await click(button("Display"));
    expect(button("Full screen")).toBeUndefined();
    expect(button("Black screen")).toBeDefined();
  });

  it("sets the notes' size and swaps the screens", async () => {
    const onResize = vi.fn();
    const onSwapScreens = vi.fn();
    await render(props({ onResize, onSwapScreens }));
    await click(button("Presenter view"));
    await click(button("Larger notes"));
    expect(onResize).toHaveBeenCalledWith(1);
    await click(button("Presenter view"));
    await click(button("Smaller notes"));
    expect(onResize).toHaveBeenCalledWith(-1);
    await click(button("Presenter view"));
    await click(button("Swap screens"));
    expect(onSwapScreens).toHaveBeenCalledTimes(1);
  });

  it("starts, pauses and resets the timer", async () => {
    const onToggleTimer = vi.fn();
    const onResetTimer = vi.fn();
    await render(props({ onToggleTimer, onResetTimer }));
    await click(button("Timer"));
    await click(button("Pause timer"));
    expect(onToggleTimer).toHaveBeenCalledTimes(1);
    await click(button("Timer"));
    await click(button("Reset timer"));
    expect(onResetTimer).toHaveBeenCalledTimes(1);
    await render(props({ watch: { ...stopwatchFrom(0), stoppedAt: 5 } }));
    await click(button("Timer"));
    expect(button("Start timer")).toBeDefined();
  });

  it("goes to a slide by its number or from the picker, and says when there is no such slide", async () => {
    const onGo = vi.fn();
    await render(props({ onGo }));
    await click(button("Go to"));
    const input = host.querySelector<HTMLInputElement>(".ks-pt-popup input");
    expect(input?.getAttribute("aria-label")).toBe("Slide number");
    expect([...host.querySelectorAll(".ks-pt-picker button")].map((b) => b.textContent)).toEqual(["1", "2", "3"]);
    await click(host.querySelectorAll(".ks-pt-picker button")[2]);
    // A slide that is picked is shown, also from under a black or a white screen.
    expect(onGo).toHaveBeenLastCalledWith({ h: 2, v: 0, f: -1 }, false);
    await click(button("Go to"));
    const field = host.querySelector<HTMLInputElement>(".ks-pt-popup input")!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(field, "9");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await key(field, "Enter");
    expect(host.querySelector(".ks-pt-note")?.textContent).toBe("There is no slide 9.");
    expect(onGo).toHaveBeenCalledTimes(1);
  });

  it("sets the options for this showing: the cursor, the numbers, loop and auto-advance", async () => {
    const onLook = vi.fn();
    await render(props({ onLook, initial: { loop: true, auto: 0 } }));
    await click(button("Options"));
    const loop = [...host.querySelectorAll('[role="menuitemcheckbox"]')].find((i) => i.textContent?.includes("Loop"));
    expect(loop?.getAttribute("aria-checked")).toBe("true");
    await click(loop);
    expect(onLook).toHaveBeenCalledWith({ loop: false });
    await click(button("Options"));
    await click([...host.querySelectorAll('[role^="menuitem"]')].find((i) => i.textContent?.includes("Hide the cursor")));
    expect(onLook).toHaveBeenCalledWith({ cursor: true });
    await click(button("Options"));
    await click([...host.querySelectorAll('[role^="menuitem"]')].find((i) => i.textContent?.includes("Slide numbers")));
    expect(onLook).toHaveBeenCalledWith({ numbers: true });
    await click(button("Options"));
    await click([...host.querySelectorAll('[role^="menuitem"]')].find((i) => i.textContent?.includes("Move on every 10 s")));
    expect(onLook).toHaveBeenCalledWith({ auto: 10 });
  });
});
