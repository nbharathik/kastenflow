// A control's title shows as the app's tooltip after a moment, its
// shortcut as a keycap, and goes back on the control when the pointer
// leaves. What can be read, and what an icon says by itself, pops up nowhere.
// The editor's text is left alone.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Icon } from "./Icon";
import { cutAfterLines, splitTip, tipOf } from "./tip";
import { TIP_DELAY_MS, Tooltips } from "./Tooltips";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("tooltips", () => {
  it("split a shortcut in brackets from the words", () => {
    expect(splitTip("Zoom in (+)")).toEqual({ text: "Zoom in", keys: "+" });
    expect(splitTip("Back to 100% (Shift+0)")).toEqual({ text: "Back to 100%", keys: "Shift+0" });
    expect(splitTip("Fit everything in view (F)")).toEqual({ text: "Fit everything in view", keys: "F" });
    expect(splitTip("Move to trash (3 cards)")).toEqual({ text: "Move to trash (3 cards)" });
    expect(splitTip("Settings")).toEqual({ text: "Settings" });
  });

  it("show a title after a moment, and give it back when the pointer leaves", () => {
    render(
      <>
        <Tooltips />
        <button type="button" title="Zoom in (+)">
          %
        </button>
        <p>Elsewhere</p>
      </>,
    );
    const button = screen.getByRole("button", { name: "%" });
    fireEvent.pointerOver(button);
    act(() => void vi.advanceTimersByTime(TIP_DELAY_MS - 50));
    expect(screen.queryByRole("tooltip")).toBeNull();
    act(() => void vi.advanceTimersByTime(50));
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toBe("Zoom in+");
    expect(tip.querySelector("kbd")?.textContent).toBe("+");
    expect(button.title).toBe("");

    act(() => void fireEvent.pointerOut(button, { relatedTarget: screen.getByText("Elsewhere") }));
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(button.getAttribute("title")).toBe("Zoom in (+)");
  });

  /** What each control of these would say. */
  const said = (controls: ReactNode) => [...render(controls).container.children].map((el) => tipOf(el as HTMLElement, (el as HTMLElement).title));

  it("say nothing that can be read already, nor its keys", () => {
    const quiet = said(
      <>
        <button type="button" title="Opens the page">
          Plan
        </button>
        <button type="button" title="Go to today (T)">
          Today
        </button>
        <button type="button" title="Picture" aria-label="Picture">
          <Icon name="image" />
          Picture
          <Icon name="chevron-down" />
        </button>
      </>,
    );
    expect(quiet).toEqual([null, null, null]);
  });

  it("say nothing over an icon everybody knows, a box to tick, or a picture to pick", () => {
    const quiet = said(
      <>
        <button type="button" title="Open beside" aria-label="Open the plan beside">
          <Icon name="peek-side" />
        </button>
        <button type="button" title="Back (Alt+←)" aria-label="Back" aria-disabled="true">
          <Icon name="back" />
        </button>
        <button type="button" role="checkbox" aria-checked="false" title="Tick it" />
        <button type="button" role="radio" aria-checked="false" title="Blue" />
        <button type="button" title="More" aria-haspopup="menu" aria-expanded="true">
          <svg />
        </button>
      </>,
    );
    expect(quiet).toEqual([null, null, null, null, null]);
  });

  it("name an icon that does not explain itself, and say why a thing is off or what is wrong with it", () => {
    const told = said(
      <>
        <button type="button" title="Customize home" aria-label="Customize home">
          <Icon name="sliders" />
        </button>
        <button type="button" title={"Journal\nWhat was written there"}>
          <svg />
        </button>
        <button type="button" title="Two comments">
          <svg /> 2<span className="sr-only">comments</span>
        </button>
        <button type="button" title="The file is not a deck" data-tip="">
          Cannot be opened
        </button>
        <button type="button" title="Sign in first" aria-disabled="true">
          Publish
        </button>
      </>,
    );
    expect(told.map((tip) => tip?.text)).toEqual(["Customize home", "Journal", "Two comments", "The file is not a deck", "Sign in first"]);
  });

  it("say a name in full where there is no room for it, and several beside each other as a list", () => {
    const { container } = render(
      <>
        <button type="button" title="Open it from here">
          <span style={{ overflowX: "hidden" }}>A very long name</span>
          <span>3 days ago</span>
        </button>
        <span title="Labels" style={{ overflowX: "hidden" }}>
          <i>Home</i>
          <i>Work</i>
        </span>
      </>,
    );
    const [button, labels] = [...container.children] as HTMLElement[];
    // Nothing is laid out in a test: these are wider than their room.
    for (const part of [button!.firstElementChild!, labels!]) Object.defineProperties(part, { scrollWidth: { value: 400 }, clientWidth: { value: 100 } });
    expect(tipOf(button!, button!.title)).toEqual({ text: "A very long name" });
    expect(tipOf(labels!, labels!.title)).toEqual({ text: "Home, Work" });
  });

  it("say a name in full where it goes on after the lines a card has for it", () => {
    const { container } = render(
      <span title="A very long name">
        <span>A very long name</span>
      </span>,
    );
    const name = container.firstElementChild as HTMLElement;
    // Three lines of words in the room of two.
    Object.defineProperties(name, { scrollHeight: { value: 60 }, clientHeight: { value: 40 } });
    expect(tipOf(name, name.title)).toBeNull();
    const styled = vi.spyOn(window, "getComputedStyle").mockImplementation((el) => ({ webkitLineClamp: el === name ? "2" : "none", overflowX: "visible" }) as CSSStyleDeclaration);
    expect(tipOf(name, name.title)).toEqual({ text: "A very long name" });
    // A letter that reaches out of its line is no line more.
    Object.defineProperty(name.firstElementChild!, "scrollHeight", { value: 4 });
    expect(cutAfterLines(name.firstElementChild!)).toBe(false);
    styled.mockRestore();
  });

  it("keep the browser's own box away while the pointer is there, also where they say nothing", () => {
    render(
      <>
        <Tooltips />
        <button type="button" title="Opens the page">
          Plan
        </button>
      </>,
    );
    const button = screen.getByRole("button", { name: "Plan" });
    fireEvent.pointerOver(button);
    act(() => void vi.advanceTimersByTime(TIP_DELAY_MS));
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(button.title).toBe("");
    fireEvent.pointerOut(button, { relatedTarget: document.body });
    expect(button.title).toBe("Opens the page");
  });

  /** What the browser would show in a box of its own: the nearest title around the pointer that says something. */
  const browserBox = (place: Element | null): string | null => (place instanceof HTMLElement ? place.title || browserBox(place.parentElement) : null);

  it("keep it away after a press too, and whatever else happens until the pointer has left", async () => {
    const bar = (title: string) => (
      <>
        <Tooltips />
        <div title="The whole row">
          <button type="button" title={title}>
            <svg />
          </button>
        </div>
        <input aria-label="Elsewhere" />
      </>
    );
    const { container, rerender } = render(bar("Show the list (Ctrl+L)"));
    const button = container.querySelector("button")!;
    const row = button.parentElement!;
    const box = () => browserBox(button);
    expect(box()).toBe("Show the list (Ctrl+L)");
    fireEvent.pointerOver(button);
    expect(box()).toBeNull();
    fireEvent.pointerDown(button);
    fireEvent.keyDown(button, { key: "a" });
    fireEvent.scroll(row);
    fireEvent.focusOut(button);
    fireEvent.blur(window);
    expect(box()).toBeNull();
    // It does something else now, and says so.
    rerender(bar("Hide the list (Ctrl+L)"));
    await act(async () => {});
    expect(box()).toBeNull();
    // On to the row around it: that one is quiet, the button has its title again.
    fireEvent.pointerOut(button, { relatedTarget: row });
    expect([button.title, row.title]).toEqual(["Hide the list (Ctrl+L)", ""]);
    fireEvent.pointerOut(row, { relatedTarget: screen.getByLabelText("Elsewhere") });
    expect([button.title, row.title]).toEqual(["Hide the list (Ctrl+L)", "The whole row"]);
    // What comes under a pointer that stands still is pressed without having been gone to.
    fireEvent.pointerDown(button);
    expect(box()).toBeNull();
  });

  it("see a title that comes or goes while the pointer is there", async () => {
    const card = (title?: string) => (
      <>
        <Tooltips />
        <div data-testid="card" title={title}>
          <button type="button">
            <svg />
          </button>
        </div>
      </>
    );
    const { container, rerender } = render(card());
    const button = container.querySelector("button")!;
    const around = screen.getByTestId("card");
    const now = async (title?: string) => {
      rerender(card(title));
      await act(async () => {});
    };
    fireEvent.pointerOver(button);
    fireEvent.pointerDown(button);
    // Picked now, and it says what comes next: in the app's own way only.
    await now("Double-click to use it");
    expect(browserBox(button)).toBeNull();
    fireEvent.pointerOver(button);
    act(() => void vi.advanceTimersByTime(TIP_DELAY_MS));
    expect(screen.getByRole("tooltip").textContent).toBe("Double-click to use it");
    // In use: there is nothing to say any more, also once the pointer has left and come back.
    fireEvent.pointerDown(button);
    await now();
    fireEvent.pointerOut(button, { relatedTarget: document.body });
    expect(around.hasAttribute("title")).toBe(false);
    fireEvent.pointerOver(button);
    act(() => void vi.advanceTimersByTime(TIP_DELAY_MS));
    expect(around.hasAttribute("title")).toBe(false);
    // Said again after the pointer has left, it stays as the app wrote it.
    fireEvent.pointerOut(button, { relatedTarget: document.body });
    await now("Double-click to use it");
    expect(around.title).toBe("Double-click to use it");
  });

  it("serve the blocks in the editor's text that are drawn by themselves, and leave those that hold text alone", () => {
    render(
      <>
        <Tooltips />
        <div className="ProseMirror" contentEditable suppressContentEditableWarning>
          <div data-testid="embed" contentEditable={false}>
            <button type="button" title="Said, not shown (Ctrl+S)" />
          </div>
          <div data-testid="toggle" contentEditable={false}>
            <button type="button" title="Fold this" />
          </div>
        </div>
      </>,
    );
    const block = (name: string, contentDOM: Node | null) => {
      const dom = screen.getByTestId(name);
      Object.assign(dom, { pmViewDesc: { contentDOM } });
      return dom.querySelector("button")!;
    };
    const mark = block("embed", null);
    fireEvent.pointerOver(mark);
    act(() => void vi.advanceTimersByTime(TIP_DELAY_MS));
    expect(screen.getByRole("tooltip").textContent).toBe("Said, not shownCtrl+S");
    act(() => void fireEvent.pointerOut(mark, { relatedTarget: document.body }));
    expect(mark.title).toBe("Said, not shown (Ctrl+S)");
    const fold = block("toggle", document.body);
    fireEvent.pointerOver(fold);
    expect(fold.title).toBe("Fold this");
  });

  it("leave it to the browser to say at the pointer where a link in a terminal leads", async () => {
    render(
      <>
        <Tooltips />
        <div className="kasten-term-host">
          <span>https://example.com/</span>
        </div>
      </>,
    );
    const link = screen.getByText("https://example.com/");
    const host = link.parentElement!;
    fireEvent.pointerOver(link);
    // The terminal gives it once it knows that the pointer is on a link.
    host.title = "https://example.com/\nCtrl+click to open";
    await act(async () => {});
    fireEvent.pointerOver(link);
    act(() => void vi.advanceTimersByTime(TIP_DELAY_MS));
    expect(host.title).toBe("https://example.com/\nCtrl+click to open");
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("leave the editor's text alone", () => {
    render(
      <>
        <Tooltips />
        <div className="ProseMirror" contentEditable suppressContentEditableWarning>
          <a href="https://example.com" title="https://example.com">
            a link
          </a>
        </div>
      </>,
    );
    fireEvent.pointerOver(screen.getByText("a link"));
    act(() => void vi.advanceTimersByTime(TIP_DELAY_MS * 2));
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(screen.getByText("a link").getAttribute("title")).toBe("https://example.com");
  });
});
