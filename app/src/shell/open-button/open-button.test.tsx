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
import { SIZE, SMALL } from "./spot";
import { ROW_OPENED } from "../../ui/useListKeys";

const SEED = {
  "library/a.md": "---\ntitle: Alpha\n---\nA\n",
  "library/b.md": "---\ntitle: Beta\n---\nB\n",
};
const state = () => useWorkspace.getState();
const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => ({}) });
/** Every thing stands here, and what says so (`data-at`) in its own place; words begin at 42 unless they say so. */
const THING = box(10, 10, 410, 44);
const placed = (el: Element | null | undefined) => {
  const at = el?.getAttribute("data-at")?.split(" ").map(Number) as [number, number, number, number] | undefined;
  return at && box(...at);
};
/** An icon of 16 px in front of a name, in the middle of its line. */
const Mark = ({ at = "18 19 34 35" }: { at?: string }) => <svg data-at={at} />;
/** Where the button stands then. */
const SPOT = { left: 14, top: 15, size: SIZE };
const ON_IT = { clientX: 26, clientY: 27 };
const BESIDE_IT = { clientX: 200, clientY: 27 };

beforeEach(async () => {
  localStorage.clear();
  usePrefs.setState({ newTabs: false, peekMode: "center", rightReplaces: true, openButton: true });
  usePeek.setState({ peek: null, back: [], forward: [], row: null });
  useWorkspace.setState({ ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  await state().connect({ client: new MemoryVault(SEED) });
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return placed(this) ?? THING;
  });
  Range.prototype.getClientRects = function (this: Range) {
    return [placed(this.startContainer.parentElement) ?? box(42, 18, 140, 36)] as unknown as DOMRectList;
  };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const button = () => screen.queryByRole("button", { name: /^Open .+ (beside|to the right)$/ });
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
async function restOn(el: Element) {
  fireEvent.pointerOver(el, BESIDE_IT);
  await wait(REST_MS + 1);
}
/** A press with the mouse: the browser sends these to the thing under the button. */
function press(el: Element, at = ON_IT, button = 0) {
  const on = { ...at, button, bubbles: true, cancelable: true };
  fireEvent.pointerDown(el, on);
  fireEvent.mouseDown(el, on);
  fireEvent.pointerUp(el, on);
  fireEvent.mouseUp(el, on);
  if (button === 0) fireEvent.click(el, on);
  else fireEvent.contextMenu(el, on);
}

function setup() {
  render(
    <>
      <ul>
        <li>
          <button type="button" {...openMenuHandlers("library/a.md")}>
            <Mark />
            <span>A card</span>
          </button>
        </li>
      </ul>
      <button type="button" {...openMenuHandlers("talks/pitch.deck")}>
        <Mark />
        <span>A deck</span>
      </button>
      <p>
        <span className="kasten-mention" data-link-path="library/b.md">
          <span className="kasten-mention-icon" data-at="18 18 36 36">
            □
          </span>
          <span>A link</span>
        </span>
        <span className="kasten-mention" data-link-path="">
          <span className="kasten-mention-icon" data-at="18 18 36 36">
            □
          </span>
          <span>No page yet</span>
        </span>
      </p>
      <div data-row="Pages|library/a.md" data-row-path="library/a.md">
        <Mark />
        <span>A sidebar row</span>
      </div>
      <div data-row="library/b.md">
        <Mark />
        <span>A list row</span>
      </div>
      <div data-row="not-a-page">
        <Mark />
        <span>Another row</span>
      </div>
      <div role="menu">
        <div {...openMenuHandlers("library/a.md")}>
          <Mark />
          <span>In a menu</span>
        </div>
      </div>
      <div className="kasten-pane">
        <div role="listbox">
          <div role="option" {...openMenuHandlers("library/b.md")}>
            <Mark />
            <span>A card to pick</span>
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
    fireEvent.pointerOver(screen.getByText("Nothing"), BESIDE_IT);
    await wait(LEAVE_MS / 2);
    // A small gap between the thing and the button.
    fireEvent.pointerOver(screen.getByText("Nothing"), ON_IT);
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
    press(screen.getByText("A card"));
    expect(usePeek.getState().peek).toEqual({ path: "library/a.md", mode: "side" });
    expect(button()).toBeNull();
    // It sleeps until the pointer moves.
    fireEvent.pointerMove(document.body, { movementX: 3 });
    await restOn(screen.getByText("A deck"));
    press(screen.getByText("A deck"));
    expect(state().layout.panes).toHaveLength(2);
  });

  it("takes the press before its thing hears of it, which has the rest of its own, and tells its list", async () => {
    const onClick = vi.fn();
    const onMouseDown = vi.fn();
    const opened = vi.fn();
    render(
      <div ref={(el) => el?.addEventListener(ROW_OPENED, (event) => opened((event.target as HTMLElement).dataset.row))}>
        <div data-row="library/a.md" onClick={onClick} onMouseDown={onMouseDown}>
          <Mark />
          <span>Alpha</span>
        </div>
        <OpenButtonHost />
      </div>,
    );
    const row = screen.getByText("Alpha");
    await restOn(row);
    press(row);
    expect(usePeek.getState().peek?.path).toBe("library/a.md");
    expect([onClick.mock.calls.length, onMouseDown.mock.calls.length, opened.mock.calls]).toEqual([0, 0, [["library/a.md"]]]);
    act(() => usePeek.getState().close());
    fireEvent.pointerMove(row, { ...BESIDE_IT, movementX: 3 });
    await wait(REST_MS + 1);
    expect(button()).toBeTruthy();
    press(row, BESIDE_IT);
    expect([onClick.mock.calls.length, onMouseDown.mock.calls.length, usePeek.getState().peek]).toEqual([1, 1, null]);
    expect(button()).toBeNull();
  });

  it("stays while the pointer goes to it, and goes with a scroll, a key or its thing", async () => {
    setup();
    const card = screen.getByText("A card");
    await restOn(card);
    fireEvent.pointerOver(card.closest("button")!, ON_IT);
    fireEvent.pointerMove(card.closest("button")!, { ...ON_IT, movementX: 3 });
    await wait(LEAVE_MS * 2);
    // It lights up under the pointer, which goes through it.
    expect(button()!.closest("[data-over]")).toBeTruthy();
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
    card.closest("button")!.dataset.opens = "library/b.md";
    await wait(50);
    expect(button()).toBeNull();
  });

  it("lists the other ways on a right-click, and does what is picked", async () => {
    setup();
    await restOn(screen.getByText("A card"));
    press(screen.getByText("A card"), ON_IT, 2);
    const items = screen.getByRole("menu", { name: "Open Alpha" }).querySelectorAll("[data-menu-label]");
    expect([...items].map((el) => el.textContent)).toEqual(["Full page", "Side peek", "Center peek", "To the right", "New tab"]);
    fireEvent.click(screen.getByRole("menuitem", { name: /^Center peek/ }));
    expect(usePeek.getState().peek).toEqual({ path: "library/a.md", mode: "center" });
    expect(button()).toBeNull();
  });

  it("is the Tab stop after the thing with the focus, and gives the focus back", async () => {
    setup();
    const card = screen.getByText("A card").closest("button")!;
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
          <Mark />
          <span>A card</span>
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
  const at = () => {
    const { left, top, width } = document.querySelector<HTMLElement>(".kasten-open-button")!.style;
    return { left: parseInt(left), top: parseInt(top), size: parseInt(width) };
  };
  const given = () => [...document.querySelectorAll("[data-open-here]")];
  /** Rests on `text` in a thing with these parts. */
  async function on(parts: React.ReactNode, text = "Alpha") {
    render(
      <>
        <div data-opens="library/a.md">{parts}</div>
        <OpenButtonHost />
      </>,
    );
    await restOn(screen.getByText(text));
  }

  it("is in the place of the icon at the left of the name, which comes back", async () => {
    await on(
      <>
        <Mark />
        <span>Alpha</span>
      </>,
    );
    expect(at()).toEqual(SPOT);
    expect(given()).toEqual([document.querySelector("svg")]);
    fireEvent.pointerDown(document.body);
    expect(given()).toEqual([]);
  });

  it("is a little smaller where the name stands close to its icon, or the row cuts it", async () => {
    await on(
      <>
        <Mark />
        <span data-at="37 18 140 36">Alpha</span>
      </>,
    );
    expect(at()).toEqual({ left: 16, top: 17, size: SMALL });
    cleanup();
    render(
      <>
        <div style={{ overflowX: "hidden" }} data-at="16 10 410 44">
          <div data-opens="library/a.md">
            <Mark />
            <span>Alpha</span>
          </div>
        </div>
        <OpenButtonHost />
      </>,
    );
    await restOn(screen.getByText("Alpha"));
    expect(at().size).toBe(SMALL);
  });

  it("is at the title of a card, whatever stands above it and below", async () => {
    await on(
      <>
        <svg data-at="18 20 218 120" />
        <span aria-hidden="true">
          <Mark at="18 130 34 146" />
          <b data-at="42 130 90 146">Next</b>
        </span>
        <p data-at="18 150 140 166">What it says</p>
        <p>
          <Mark at="18 170 34 186" />
          <b data-at="42 169 140 187">Alpha</b>
        </p>
        <p>
          <Mark at="18 190 34 206" />
          <span data-at="42 190 140 206">A project</span>
        </p>
      </>,
    );
    expect(at()).toEqual({ left: 14, top: 166, size: SIZE });
  });

  it("is not there where a name has no icon, or a control stands in its place", async () => {
    await on(
      <>
        <span>Alpha</span>
        <Mark at="150 19 166 35" />
        <span data-at="170 18 220 36">A project</span>
      </>,
    );
    expect(button()).toBeNull();
    cleanup();
    await on(
      <>
        <button type="button" aria-label="Done">
          <Mark />
        </button>
        <span>Alpha</span>
      </>,
    );
    expect(button()).toBeNull();
    cleanup();
    // The name's own button is none of these.
    await on(
      <button type="button">
        <Mark />
        <span>Alpha</span>
      </button>,
    );
    expect(at()).toEqual(SPOT);
  });

  it("is in the place of a link's icon, in a line of text and alone, and not while that is a box to pick it", async () => {
    setup();
    await restOn(screen.getByText("A link"));
    const icon = document.querySelector<HTMLElement>("[data-link-path='library/b.md'] .kasten-mention-icon")!;
    expect(given()).toEqual([icon]);
    expect(at().size).toBe(SMALL);
    fireEvent.pointerDown(document.body);
    icon.setAttribute("role", "checkbox");
    fireEvent.pointerMove(screen.getByText("A link"), { ...BESIDE_IT, movementX: 3 });
    await wait(REST_MS + 1);
    expect(button()).toBeNull();
  });

  it("is not on the small entries of the calendar, nor in the sidebar", async () => {
    for (const className of ["kasten-cal-chip", "kasten-cal-bar", "side"]) {
      render(
        <>
          <div className={className} data-opens="library/a.md">
            <Mark />
            <span>Alpha</span>
          </div>
          <OpenButtonHost />
        </>,
      );
      await restOn(screen.getByText("Alpha"));
      expect(button()).toBeNull();
      cleanup();
    }
  });
});
