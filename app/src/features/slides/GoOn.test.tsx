// "Go on with": which deck stands first on the Slides page, and how the arrows go from section to section.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { DeckInfo } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout, openTab } from "../workspace/tabs";
import { keepDeckUi, resetDeckUi } from "./deck-ui";
import { deckToGoOnWith, GoOn } from "./GoOn";
import { goOnIn, leaves } from "./sections";

const deck = (name: string, over: Partial<DeckInfo> = {}): DeckInfo => ({ path: `library/${name}.deck`, title: name, project: null, slides: 3, modified: 1, size: 10, problem: null, ...over });
const A = deck("A");
const B = deck("B");
const HOME = initialLayout({ view: "slides" });

beforeEach(() => void resetDeckUi());
beforeEach(() => useWorkspace.setState({ ...derive(HOME), recent: [], client: null }));
afterEach(cleanup);

it("is the deck open in a tab, else the one visited last that is there and can be read", () => {
  expect(deckToGoOnWith([A, B], HOME, [])).toBeNull();
  expect(deckToGoOnWith([A, B], HOME, ["page.md", "library/gone.deck", B.path, A.path])).toBe(B);
  expect(deckToGoOnWith([A, deck("B", { problem: "broken" })], HOME, [B.path, A.path])).toBe(A);
  const left = { panel: null, dock: null, view: "edit" as const, slideId: "s2", slideSelection: [], selection: [], filmstripOpen: true, filmstripWidth: null, filmstripScroll: 0 };
  keepDeckUi(A.path, left, 1);
  expect(deckToGoOnWith([A, B], HOME, [])).toBe(A);
  expect(deckToGoOnWith([A, B], openTab(HOME, { view: "slides", path: A.path }), [B.path])).toBe(A);
});

it("opens with Enter, and is not there when no deck was left", () => {
  useWorkspace.setState({ recent: [B.path] });
  const view = render(<GoOn decks={[A, B]} idle={() => true} menuOf={() => []} onLeave={vi.fn()} />);
  const list = screen.getByRole("grid", { name: "The deck you left" });
  list.focus();
  fireEvent.keyDown(list, { key: "Enter" });
  expect(useWorkspace.getState().place).toEqual({ view: "slides", path: B.path });
  view.rerender(<GoOn decks={[]} idle={() => true} menuOf={() => []} onLeave={vi.fn()} />);
  expect(screen.queryByRole("grid")).toBeNull();
});

it("goes on with one Enter as the page opens, unless the keys are on a deck of the list", () => {
  useWorkspace.setState({ recent: [B.path] });
  let idle = false;
  render(<GoOn decks={[A, B]} idle={() => idle} menuOf={() => []} onLeave={vi.fn()} />);
  fireEvent.keyDown(document.body, { key: "Enter" });
  expect(useWorkspace.getState().place.path).toBeUndefined();
  idle = true;
  fireEvent.keyDown(document.body, { key: "Enter" });
  expect(useWorkspace.getState().place.path).toBe(B.path);
});

it("leaves a list at its first and its last line only", () => {
  const key = (name: string) => ({ key: name, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false });
  expect(leaves(key("ArrowUp"), 2, 7, 3)).toBe("up");
  expect(leaves(key("ArrowUp"), 3, 7, 3)).toBeNull();
  expect(leaves(key("ArrowDown"), 5, 7, 3)).toBeNull();
  expect(leaves(key("ArrowDown"), 6, 7, 3)).toBe("down");
  expect(leaves({ ...key("ArrowDown"), shiftKey: true }, 6, 7, 3)).toBeNull();
});

it("goes on in the next list, and stays at the ends of the page", () => {
  const { container } = render(
    <div>
      <div data-list-keys="" tabIndex={0} data-testid="one" />
      <div data-list-keys="" tabIndex={0} data-testid="two" />
    </div>,
  );
  screen.getByTestId("one").focus();
  goOnIn(container, "up");
  expect(document.activeElement).toBe(screen.getByTestId("one"));
  goOnIn(container, "down");
  expect(document.activeElement).toBe(screen.getByTestId("two"));
});
