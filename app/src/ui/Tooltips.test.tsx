// A control's title shows as the app's tooltip after a moment, its
// shortcut as a keycap, and goes back on the control when the pointer
// leaves. The editor's text is left alone.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { splitTip, TIP_DELAY_MS, tipOf, Tooltips } from "./Tooltips";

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
          +
        </button>
        <p>Elsewhere</p>
      </>,
    );
    const button = screen.getByRole("button", { name: "+" });
    fireEvent.pointerOver(button);
    act(() => void vi.advanceTimersByTime(TIP_DELAY_MS - 50));
    expect(screen.queryByRole("tooltip")).toBeNull();
    act(() => void vi.advanceTimersByTime(50));
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toBe("Zoom in+");
    expect(tip.querySelector("kbd")?.textContent).toBe("+");
    expect(button.hasAttribute("title")).toBe(false);

    act(() => void fireEvent.pointerOut(button, { relatedTarget: screen.getByText("Elsewhere") }));
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(button.getAttribute("title")).toBe("Zoom in (+)");
  });

  it("say nothing that can be read already, never contents and never more than one line", () => {
    const { container } = render(
      <>
        <button type="button" title="Opens the page">
          Plan
        </button>
        <button type="button" title="Go to today (T)">
          Today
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
    const said = [...container.querySelectorAll("button")].map((el) => tipOf(el, el.title));
    expect(said).toEqual([null, { text: "Go to today", keys: "T" }, { text: "Journal" }, { text: "Two comments" }, { text: "The file is not a deck" }, { text: "Sign in first" }]);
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
    expect(button.hasAttribute("title")).toBe(false);
    fireEvent.pointerOut(button, { relatedTarget: document.body });
    expect(button.title).toBe("Opens the page");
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
