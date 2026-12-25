// Coming back to Slides: "Go to Slides" and the sidebar's Slides bring an open deck forward instead of replacing it, and the Slides
// home says which decks are open and goes back to them.

import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useChat } from "../chat/store";
import { resetChat, scriptedChat } from "../chat/test-kit";
import { newThread } from "../chat/thread";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout, openTab, split, type Layout } from "../workspace/tabs";
import { continueDeck, deckTabs, goToSlides } from "./return-to-slides";
import { SlidesHome } from "./SlidesHome";
import { useDecks } from "./store";

const A = "decks/a.deck";
const B = "decks/b.deck";
const show = (layout: Layout) => useWorkspace.setState(derive(layout));
const state = () => useWorkspace.getState();
const tabsOf = (n = 0) => state().layout.panes[n]!.tabs.map((t) => t.place.path ?? t.place.view);

beforeEach(() => {
  resetChat(scriptedChat());
  useDecks.setState({ list: [{ path: A, title: "Talk A", slides: 3, problem: null } as never, { path: B, title: "Talk B", slides: 1, problem: null } as never], loaded: true });
  useWorkspace.setState({ recent: [], notes: [], toasts: [] });
});
afterEach(cleanup);

describe("Go to Slides", () => {
  it("brings the open deck's tab forward, and does not turn any tab into the Slides home", () => {
    show(openTab(openTab(initialLayout({ view: "page", path: "a.md" }), { view: "slides", path: A }), { view: "page", path: "b.md" }));
    expect(state().place.path).toBe("b.md");
    goToSlides();
    expect(state().place).toEqual({ view: "slides", path: A });
    expect(tabsOf()).toEqual(["a.md", A, "b.md"]);
  });

  it("finds a deck open in the other pane and focuses that pane", () => {
    const two = split(initialLayout({ view: "slides", path: A }), { view: "page", path: "a.md" });
    show(two);
    expect(state().layout.focus).toBe(two.panes[1]!.id);
    goToSlides();
    expect(state().layout.focus).toBe(two.panes[0]!.id);
    expect(state().place.path).toBe(A);
  });

  it("opens the Slides home when no deck is open", () => {
    show(initialLayout({ view: "page", path: "a.md" }));
    goToSlides();
    expect(state().place).toEqual({ view: "slides" });
  });

  it("opens the home in a tab of its own from inside a deck, leaving the deck's tab alone", () => {
    show(initialLayout({ view: "slides", path: A }));
    goToSlides();
    expect(state().place).toEqual({ view: "slides" });
    expect(tabsOf()).toEqual([A, "slides"]);
  });

  it("goes where a click with a key asks, deck open or not", () => {
    show(openTab(initialLayout({ view: "page", path: "a.md" }), { view: "slides", path: A }));
    act(() => state().selectTab(state().layout.panes[0]!.id, state().layout.panes[0]!.tabs[0]!.id));
    goToSlides("tab");
    expect(state().place).toEqual({ view: "slides" });
  });

  it("puts the shown deck first among the open ones", () => {
    show(openTab(openTab(initialLayout({ view: "page", path: "a.md" }), { view: "slides", path: A }), { view: "slides", path: B }));
    expect(deckTabs(state().layout).map((t) => t.path)).toEqual([B, A]);
  });
});

describe("going on with a deck", () => {
  const cards = () => [...document.querySelectorAll<HTMLElement>("[data-row]")];
  const card = (path: string) => cards().find((each) => each.dataset.row === path)!;

  it("focuses the open tab, or opens the deck", () => {
    show(openTab(initialLayout({ view: "page", path: "a.md" }), { view: "slides", path: A }));
    act(() => state().selectTab(state().layout.panes[0]!.id, state().layout.panes[0]!.tabs[0]!.id));
    continueDeck(A);
    expect(state().place.path).toBe(A);
    continueDeck(B);
    expect(state().place).toEqual({ view: "slides", path: B });
  });

  it("the Slides home says which deck is open, in its place among the others, and goes back to its tab in one click", () => {
    show(openTab(initialLayout({ view: "slides" }), { view: "slides", path: A }));
    act(() => state().selectTab(state().layout.panes[0]!.id, state().layout.panes[0]!.tabs[0]!.id));
    render(<SlidesHome />);
    expect(cards()).toHaveLength(2);
    expect(card(A).querySelector(".sh-open")?.textContent).toBe("Open");
    expect(card(B).querySelector(".sh-open")).toBeNull();
    fireEvent.click(card(A));
    expect(state().place).toEqual({ view: "slides", path: A });
    expect(tabsOf()).toEqual(["slides", A]);
  });

  it("says when the assistant works on the deck", () => {
    show(initialLayout({ view: "slides" }));
    render(<SlidesHome />);
    expect(card(A).textContent).not.toContain("assistant");
    act(() => useChat.setState({ threads: { w: { ...newThread({ id: "w" }), streaming: true, bound: { kind: "deck", path: A } } } }));
    expect(card(A).textContent).toContain("The assistant is working on it");
  });
});
