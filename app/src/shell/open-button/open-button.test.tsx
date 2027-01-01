import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePeek } from "../../features/peek/store";
import { usePrefs } from "../../features/workspace/prefs";
import { MemoryVault } from "../../features/workspace/preview/memory-vault";
import { useWorkspace } from "../../features/workspace/store";
import { derive } from "../../features/workspace/store-layout";
import { initialLayout } from "../../features/workspace/tabs";
import { REST_MS } from "../../lib/motion";
import { openMenuHandlers } from "../open-menu";
import { OpenButton } from ".";
import OpenButtonHost, { LEAVE_MS } from "./OpenButtonHost";
import { placeIn, SIZE, SMALL } from "./spot";
import type { Word } from "./words";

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
          <span className="kasten-mention-icon">□</span>
          <span>A link</span>
        </span>
        <span className="kasten-mention" data-link-path="">
          <span className="kasten-mention-icon">□</span>
          <span>No page yet</span>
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
  it("stands right behind what is too short for it, such as a timeline's bar of two days", async () => {
    vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
      const short = { ...rect, left: 100, right: 130, width: 30, x: 100 };
      return this.hasAttribute("data-open-after") ? { ...short, left: 134, right: 210, width: 76, x: 134 } : this.hasAttribute("data-opens") ? short : rect;
    });
    render(
      <>
        <div data-opens="library/a.md">
          <span data-open-after="">Alpha</span>
        </div>
        <OpenButtonHost />
      </>,
    );
    await restOn(screen.getByText("Alpha"));
    // Behind the name, which stands beside the bar, and on its middle.
    const at = button()!.closest<HTMLElement>("[style]")!.style;
    expect([at.left, at.top]).toEqual(["214px", "15px"]);
  });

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

  it("goes once the pointer has left its card, also while it passes over others, and stays on the way to the button", async () => {
    setup();
    await restOn(screen.getByText("A card"));
    for (const text of ["A link", "A sidebar row", "A list row"]) {
      fireEvent.pointerOver(screen.getByText(text));
      await wait(LEAVE_MS / 2);
    }
    expect(button()).toBeNull();
    // What it comes to rest on has one of its own.
    await wait(REST_MS);
    expect(button()?.getAttribute("aria-label")).toBe("Open Beta beside");
    fireEvent.pointerOver(screen.getByText("Nothing"));
    await wait(LEAVE_MS / 2);
    fireEvent.pointerOver(button()!);
    await wait(LEAVE_MS * 2);
    expect(button()).toBeTruthy();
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

  it("lists the other ways on a right-click, and does what is picked", async () => {
    setup();
    await restOn(screen.getByText("A card"));
    fireEvent.contextMenu(button()!);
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
  const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
  const text = (left: number, right: number, top = 108, more: Partial<Word> = {}): Word => ({ ...box(left, top, right, top + 18), text: true, ...more });
  /** A name in a box that ends in "…" when it is too long. */
  const name = (right: number, room: [number, number], top?: number): Word => text(room[0], right, top, { name: { el: document.body, left: room[0], right: room[1] } });
  const lies = (words: readonly Word[], at: { left: number; top: number }) => words.some((word) => word.left < at.left + SIZE && at.left < word.right && word.top < at.top + SIZE - 3 && at.top + 3 < word.bottom);

  it("is at the end of a row, or in the free place left of what stands there", () => {
    const row = box(0, 100, 500, 134);
    expect(placeIn([text(10, 90)], row, row)).toEqual({ left: 496 - SIZE, top: 105, size: SIZE });
    const dated = [text(10, 90), text(420, 490)];
    expect(placeIn(dated, row, row)).toEqual({ left: 416 - SIZE, top: 105, size: SIZE });
    expect(lies(dated, placeIn(dated, row, row)!)).toBe(false);
  });

  it("cuts a long name earlier, and is not there when nothing gives way", () => {
    const row = box(0, 100, 500, 134);
    const long = [name(410, [10, 410]), text(420, 490)];
    const spot = placeIn(long, row, row)!;
    expect(spot.left).toBe(410 - SIZE);
    // The name ends before the button.
    expect(410 - spot.room!.width).toBeLessThan(spot.left);
    expect(placeIn([text(10, 410), text(420, 490)], row, row)).toBeNull();
    expect(placeIn([name(80, [10, 80]), text(84, 490)], row, row)).toBeNull();
  });

  it("is on the title's line of a card, and only where that line is in sight", () => {
    const card = box(0, 100, 300, 300);
    const words = [text(16, 280, 116), text(16, 280, 136), text(16, 120, 240, { strong: true }), text(16, 90, 262)];
    expect(placeIn(words, card, card)).toEqual({ left: 292 - SIZE, top: 249 - SIZE / 2, size: SIZE });
    expect(placeIn(words, card, box(0, 100, 300, 250))).toBeNull();
  });

  it("takes the place of a link's icon, which comes back", async () => {
    setup();
    await restOn(screen.getByText("A link"));
    const icon = document.querySelector<HTMLElement>("[data-link-path='library/b.md'] .kasten-mention-icon")!;
    expect(icon.dataset.openHere).toBe("");
    expect(document.querySelector<HTMLElement>(".kasten-open-button")!.style.width).toBe(`${SMALL}px`);
    fireEvent.pointerDown(document.body);
    expect(icon.dataset.openHere).toBeUndefined();
  });

  it("is at the end of a link with a line to itself, whose icon is the box to pick it", async () => {
    render(
      <>
        <p>
          <span className="kasten-mention is-block" data-link-path="library/b.md" data-pick="">
            <span className="kasten-mention-icon">□</span>
            <span className="kasten-mention-title">A link alone</span>
          </span>
        </p>
        <OpenButtonHost />
      </>,
    );
    await restOn(screen.getByText("A link alone"));
    expect(document.querySelector<HTMLElement>(".kasten-mention-icon")!.dataset.openHere).toBeUndefined();
    const { left, width } = document.querySelector<HTMLElement>(".kasten-open-button")!.style;
    expect([left, width]).toEqual([`${410 - 4 - SIZE}px`, `${SIZE}px`]);
  });

  it("is not on a chip", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ ...rect, right: 90, width: 80 });
    setup();
    await restOn(screen.getByText("A card"));
    expect(button()).toBeNull();
  });
});
