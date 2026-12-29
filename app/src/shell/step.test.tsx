// One press is one step back or forward, however it is made: from the
// toolbar, the keyboard, the mouse's side buttons or the palette. An open
// peek closes first, and that is the step.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { usePeek } from "../features/peek/store";
import { loadNotePage } from "../features/workspace/page/LazyNotePage";
import { MemoryVault } from "../features/workspace/preview/memory-vault";
import { COMMANDS } from "../features/workspace/overlays/commands";
import { derive } from "../features/workspace/store-layout";
import { useWorkspace } from "../features/workspace/store";
import { initialLayout } from "../features/workspace/tabs";
import { AppShell } from "./AppShell";
import { pressHalves } from "./mouse-nav";

const NAMES = ["one", "two", "three"];
const SEED = Object.fromEntries(NAMES.map((name) => [`library/${name}.md`, `---\ntitle: Page ${name}\n---\nText.\n`]));
const here = () => useWorkspace.getState().place.path;
const peek = () => usePeek.getState().peek;

/** What a real press of the mouse's back button sends, its own event or the webview's step in its history first. */
const mouse = (order: "button" | "history", on: Element) => {
  fireEvent.pointerDown(on, { button: 3 });
  fireEvent.mouseDown(on, { button: 3 });
  const halves = [() => fireEvent.mouseUp(on, { button: 3 }), () => fireEvent(window, new PopStateEvent("popstate"))];
  for (const half of order === "button" ? halves : halves.reverse()) half();
};
const click = (on: Element) => {
  fireEvent.pointerDown(on, { button: 0 });
  fireEvent.pointerUp(on, { button: 0 });
  fireEvent.click(on, { detail: 1 });
};
const WAYS: [string, () => void][] = [
  ["the toolbar", () => click(screen.getByRole("button", { name: "Back" }))],
  ["the keyboard", () => void fireEvent.keyDown(document.body, { key: "ArrowLeft", altKey: true })],
  ["the mouse", () => mouse("button", screen.getByRole("region", { name: "Pane" }))],
  ["the mouse, when the webview goes back first", () => mouse("history", screen.getByRole("region", { name: "Pane" }))],
  ["the palette", () => COMMANDS.find((c) => c.id === "back")!.run()],
];

beforeAll(async () => {
  // Loaded on first use, which takes longer than a test waits on a busy machine.
  await Promise.all([loadNotePage(), import("./peek/PagePeek")]);
}, 240_000);
beforeEach(async () => {
  localStorage.clear();
  useWorkspace.setState({ ...derive(initialLayout()), notes: [], recent: [], stack: [], stackOpen: false });
  usePeek.setState({ peek: null });
  render(<AppShell connect={async () => ({ client: new MemoryVault(SEED) })} />);
  await screen.findByRole("navigation", { name: "Sidebar" });
  for (const name of NAMES) await act(async () => useWorkspace.getState().openPath(`library/${name}.md`));
}, 60_000);
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("one step back", () => {
  it.each(WAYS)("from %s closes an open peek, then goes one page back", async (_way, press) => {
    await act(async () => usePeek.getState().open("library/one.md", "side"));
    await screen.findByRole("dialog", { name: "Page peek" });
    await act(async () => press());
    expect(peek()).toBeNull();
    expect(here()).toBe("library/three.md");
    await act(async () => press());
    expect(here()).toBe("library/two.md");
  });

  it("goes through the pages seen in a peek first, closes it, and forward is the same way round", async () => {
    const [, , , mouseBack] = WAYS;
    await act(async () => usePeek.getState().open("library/one.md", "side"));
    await act(async () => usePeek.getState().open("library/two.md"));
    await screen.findByRole("dialog", { name: "Page peek" });
    await act(async () => mouseBack![1]());
    expect(peek()?.path).toBe("library/one.md");
    await act(async () => mouseBack![1]());
    expect(peek()).toBeNull();
    const forward = () => act(async () => click(screen.getByRole("button", { name: "Forward" })));
    await forward();
    expect(peek()).toEqual({ path: "library/one.md", mode: "side" });
    await forward();
    expect(peek()?.path).toBe("library/two.md");
    expect(here()).toBe("library/three.md");
  });

  it("closes a center peek from the keyboard and the mouse too, and leaves any other dialog alone", async () => {
    for (const press of [WAYS[1]![1], WAYS[2]![1]]) {
      await act(async () => usePeek.getState().open("library/one.md", "center"));
      await screen.findByRole("dialog", { name: "Page peek" });
      await act(async () => press());
      expect(peek()).toBeNull();
      expect(here()).toBe("library/three.md");
    }
    document.body.insertAdjacentHTML("beforeend", '<div role="dialog" aria-modal="true" aria-label="Templates"></div>');
    await act(async () => WAYS.slice(1, 4).forEach(([, press]) => press()));
    expect(here()).toBe("library/three.md");
    document.body.lastElementChild!.remove();
  });

  it("is one step however long the key is held, and the next press steps again wherever the focus came back to", async () => {
    // A chosen card on a board takes Alt+← for itself: it moves to the next column.
    const card = document.createElement("button");
    const moved = vi.fn((event: Event) => event.preventDefault());
    card.addEventListener("keydown", moved);
    document.body.append(card);
    const key = { key: "ArrowLeft", altKey: true };
    await act(async () => {
      fireEvent.keyDown(document.body, key);
      card.focus();
      fireEvent.keyDown(card, { ...key, repeat: true });
      fireEvent.keyDown(card, { ...key, repeat: true });
    });
    expect(here()).toBe("library/two.md");
    await act(async () => void fireEvent.keyDown(card, key));
    expect(here()).toBe("library/one.md");
    expect(moved).not.toHaveBeenCalled();
    // Once something else is pressed, the card has its keys back.
    await act(async () => {
      fireEvent.pointerDown(card);
      fireEvent.keyDown(card, key);
    });
    expect(moved).toHaveBeenCalledTimes(1);
    expect(here()).toBe("library/one.md");
    card.remove();
  });
});

describe("the pages behind Back and Forward", () => {
  const button = (name: string) => screen.getByRole("button", { name });
  const listed = () => within(screen.getByRole("menu")).getAllByRole("menuitem").map((item) => item.textContent);

  it("are listed by holding the button, which is then no step, and choosing one goes there", async () => {
    vi.useFakeTimers();
    fireEvent.pointerDown(button("Back"), { button: 0 });
    act(() => void vi.advanceTimersByTime(500));
    expect(listed()).toEqual(["Page two", "Page one", "Home"]);
    fireEvent.pointerUp(button("Back"), { button: 0 });
    fireEvent.click(button("Back"), { detail: 1 });
    vi.useRealTimers();
    expect(here()).toBe("library/three.md");
    // Letting go leaves the list open; a click on the button closes it, and is no step either.
    expect(listed()).toEqual(["Page two", "Page one", "Home"]);
    await act(async () => {
      fireEvent.pointerDown(button("Back"), { button: 0 });
      fireEvent.pointerUp(button("Back"), { button: 0 });
      fireEvent.click(button("Back"), { detail: 1 });
    });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(here()).toBe("library/three.md");
    await act(async () => fireEvent.contextMenu(button("Back")));
    await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: "Page one" })));
    expect(here()).toBe("library/one.md");
    expect(screen.queryByRole("menu")).toBeNull();
    await act(async () => fireEvent.keyDown(button("Forward"), { key: "ArrowDown" }));
    expect(listed()).toEqual(["Page two", "Page three"]);
    expect(document.activeElement?.textContent).toBe("Page two");
  });
});

describe("a press of the mouse's button that arrives twice", () => {
  it("is taken once, also when presses follow each other quickly", () => {
    let time = 0;
    const steps: number[] = [];
    const press = pressHalves((button) => steps.push(button), () => time);
    // Two presses whose other halves come late, then two in the other order.
    for (const half of ["button", "button", "history", "history", "history", "button", "history", "button"] as const) {
      time += 60;
      press(half);
    }
    expect(steps).toEqual([3, 3, 3, 3]);
    // A swipe has no button, and a forward press no other half.
    time += 1000;
    press("history");
    time += 1000;
    press("button", 4);
    press("history");
    expect(steps).toEqual([3, 3, 3, 3, 3, 4, 3]);
  });
});
