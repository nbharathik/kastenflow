import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePeek } from "../../features/peek/store";
import { usePrefs } from "../../features/workspace/prefs";
import { MemoryVault } from "../../features/workspace/preview/memory-vault";
import { useWorkspace } from "../../features/workspace/store";
import { derive } from "../../features/workspace/store-layout";
import { initialLayout } from "../../features/workspace/tabs";
import { openMenuHandlers } from "../open-menu";
import { OpenButton } from ".";
import OpenButtonHost, { LEAVE_MS, REST_MS } from "./OpenButtonHost";
import { spotIn, WIDTH } from "./spot";

const SEED = {
  "library/a.md": "---\ntitle: Alpha\n---\nA\n",
  "library/b.md": "---\ntitle: Beta\n---\nB\n",
};
const state = () => useWorkspace.getState();
const rect = { left: 10, top: 10, right: 410, bottom: 44, width: 400, height: 34, x: 10, y: 10, toJSON: () => ({}) };

beforeEach(async () => {
  localStorage.clear();
  usePrefs.setState({ newTabs: false, peekMode: "center", rightReplaces: true, openButton: true });
  usePeek.setState({ peek: null, back: [], forward: [], row: null });
  useWorkspace.setState({ ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  await state().connect({ client: new MemoryVault(SEED) });
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(rect);
  vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([rect] as unknown as DOMRectList);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const button = () => screen.queryByRole("button", { name: /^Open .+ (beside|to the right)$/ });
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
async function restOn(el: Element) {
  fireEvent.pointerOver(el);
  await wait(REST_MS + 1);
}

function setup() {
  render(
    <>
      <ul>
        <li>
          <button type="button" {...openMenuHandlers("library/a.md")}>
            A card
          </button>
        </li>
      </ul>
      <button type="button" {...openMenuHandlers("talks/pitch.deck")}>
        A deck
      </button>
      <p>
        <span className="kasten-mention" data-link-path="library/b.md">
          A link
        </span>
        <span className="kasten-mention" data-link-path="">
          No page yet
        </span>
      </p>
      <div data-row="Pages|library/a.md" data-row-path="library/a.md">
        A sidebar row
      </div>
      <div data-row="library/b.md">A list row</div>
      <div data-row="not-a-page">Another row</div>
      <div role="menu">
        <div {...openMenuHandlers("library/a.md")}>In a menu</div>
      </div>
      <div className="kasten-pane">
        <div role="listbox">
          <div role="option" {...openMenuHandlers("library/b.md")}>
            A card to pick
          </div>
        </div>
      </div>
      <p>Nothing</p>
      <OpenButtonHost />
    </>,
  );
}

describe("the open button", () => {
  it("shows on a card, a link in text and a row, after a short rest", async () => {
    setup();
    fireEvent.pointerOver(screen.getByText("A card"));
    expect(button()).toBeNull();
    await wait(REST_MS + 1);
    expect(button()?.getAttribute("aria-label")).toBe("Open Alpha beside");
    for (const [text, name] of [["A link", "Beta"], ["A sidebar row", "Alpha"], ["A list row", "Beta"], ["A card to pick", "Beta"]] as const) {
      await restOn(screen.getByText(text));
      expect(button()?.getAttribute("aria-label")).toBe(`Open ${name} beside`);
    }
  });

  it("does not show on what opens nothing, in a menu, for touch or for the page already in the peek", async () => {
    setup();
    for (const text of ["No page yet", "Another row", "In a menu", "Nothing"]) {
      await restOn(screen.getByText(text));
      await wait(LEAVE_MS);
      expect(button()).toBeNull();
    }
    act(() => usePeek.getState().open("library/a.md", "side"));
    await restOn(screen.getByText("A card"));
    expect(button()).toBeNull();
  });

  it("opens beside with one click, and a deck to the right", async () => {
    setup();
    await restOn(screen.getByText("A card"));
    fireEvent.click(button()!);
    expect(usePeek.getState().peek).toEqual({ path: "library/a.md", mode: "side" });
    expect(button()).toBeNull();
    // It sleeps until the pointer moves.
    fireEvent.pointerMove(document.body, { movementX: 3 });
    await restOn(screen.getByText("A deck"));
    fireEvent.click(button()!);
    expect(state().layout.panes).toHaveLength(2);
  });

  it("stays while the pointer goes to it, and goes with a scroll, a key or its thing", async () => {
    setup();
    const card = screen.getByText("A card");
    await restOn(card);
    fireEvent.pointerOver(screen.getByText("Nothing"));
    fireEvent.pointerOver(button()!);
    await wait(LEAVE_MS * 2);
    expect(button()).toBeTruthy();
    fireEvent.scroll(document.body);
    expect(button()).toBeNull();
    await restOn(card);
    expect(button()).toBeNull();
    fireEvent.pointerMove(card, { movementX: 3 });
    await wait(REST_MS + 1);
    expect(button()).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "x" });
    expect(button()).toBeNull();
    fireEvent.pointerMove(card, { movementX: 3 });
    await wait(REST_MS + 1);
    card.dataset.opens = "library/b.md";
    await wait(50);
    expect(button()).toBeNull();
  });

  it("lists the other ways, and does what is picked", async () => {
    setup();
    await restOn(screen.getByText("A card"));
    fireEvent.click(screen.getByRole("button", { name: "Other ways to open Alpha" }));
    const items = screen.getByRole("menu", { name: "Open Alpha" }).querySelectorAll("[data-menu-label]");
    expect([...items].map((el) => el.textContent)).toEqual(["Full page", "Side peek", "Center peek", "To the right", "New tab"]);
    fireEvent.click(screen.getByRole("menuitem", { name: /^Center peek/ }));
    expect(usePeek.getState().peek).toEqual({ path: "library/a.md", mode: "center" });
    expect(button()).toBeNull();
  });

  it("is the Tab stop after the thing with the focus, and gives the focus back", async () => {
    setup();
    const card = screen.getByText("A card");
    fireEvent.keyDown(document.body, { key: "Tab" });
    act(() => card.focus());
    expect(button()).toBeTruthy();
    expect(fireEvent.keyDown(card, { key: "Tab" })).toBe(false);
    expect(document.activeElement).toBe(button());
    fireEvent.keyDown(button()!, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(card);
    fireEvent.keyDown(card, { key: "Tab" });
    // On from the button: the browser takes the step, from the thing.
    expect(fireEvent.keyDown(button()!, { key: "Tab" })).toBe(true);
    expect(document.activeElement).toBe(card);
    expect(button()).toBeNull();

    act(() => card.blur());
    act(() => card.focus());
    fireEvent.keyDown(card, { key: "Tab" });
    fireEvent.keyDown(button()!, { key: "ArrowDown" });
    expect(document.activeElement?.textContent).toMatch(/^Full page/);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Open Alpha" })).toBeNull();
    expect(document.activeElement).toBe(card);
    fireEvent.keyDown(card, { key: "Escape" });
    expect(button()).toBeNull();
    // Put away: Tab goes on as if it were not there.
    expect(fireEvent.keyDown(card, { key: "Tab" })).toBe(true);
  });

  it("is not there while the setting is off", async () => {
    usePrefs.setState({ openButton: false });
    render(
      <>
        <button type="button" {...openMenuHandlers("library/a.md")}>
          A card
        </button>
        <OpenButton />
      </>,
    );
    await wait(4000);
    await restOn(screen.getByText("A card"));
    expect(button()).toBeNull();
    act(() => usePrefs.setState({ openButton: true }));
    await vi.waitFor(async () => {
      await wait(600);
      await restOn(document.body);
      await restOn(screen.getByText("A card"));
      expect(button()).toBeTruthy();
    });
  });
});

describe("where it goes", () => {
  const view = { left: 0, top: 0, right: 1000, bottom: 800 };
  const at = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
  it("is left of a row's own actions, after a link, and in a card's corner", () => {
    const row = at(0, 100, 500, 134);
    expect(spotIn(row, row, view, [], false)).toEqual({ left: 494 - WIDTH, top: 105 });
    expect(spotIn(row, row, view, [at(450, 105, 500, 129)], false)).toEqual({ left: 446 - WIDTH, top: 105 });
    const link = at(200, 100, 260, 120);
    expect(spotIn(link, link, view, [], true)).toEqual({ left: 262, top: 98 });
    const card = at(0, 100, 300, 300);
    expect(spotIn(card, card, view, [], false)).toEqual({ left: 292 - WIDTH, top: 108 });
    expect(spotIn(card, at(0, 100, 0, 100), view, [], false)).toBeNull();
  });
});
