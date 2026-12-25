// The drawer: slides of the other decks come in, are found by words, picked without a mouse and added, and it stays open.

import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { mountDialogs } from "../dialogs/test-kit.tsx";
import { forgetDecks } from "./read-decks.ts";

beforeEach(forgetDecks);
afterEach(cleanup);

async function open() {
  const engine = await newDeck("Results");
  for (const title of ["Revenue", "Costs"]) engine.apply("add_slide", { layout: "title-body", content: { title, body: "Point" } });
  const text = engine.save();
  const kit = await mountDialogs();
  kit.host.decks = { list: async () => [{ id: "results.deck", title: "Results", slides: 3, modified: 1 }], read: async () => text };
  act(() => kit.ui.openDialog("reuse-slides"));
  await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3));
  return kit;
}

it("adds slides picked with the keys, stays open and offers one undo", async () => {
  const { session } = await open();
  const before = session.deck.slides.length;
  const search = screen.getByRole("searchbox");
  expect(document.activeElement).toBe(search);
  fireEvent.keyDown(search, { key: "ArrowDown" });
  const list = screen.getByRole("listbox", { name: "Slides" });
  expect(document.activeElement).toBe(list);
  fireEvent.keyDown(list, { key: "ArrowRight" });
  fireEvent.keyDown(list, { key: "ArrowRight", shiftKey: true });
  expect(screen.getAllByRole("option", { selected: true })).toHaveLength(2);
  fireEvent.keyDown(list, { key: "Enter" });
  expect(session.deck.slides).toHaveLength(before + 2);
  expect(screen.getByRole("dialog")).toBeTruthy();
  expect(screen.getAllByRole("option", { selected: false })).toHaveLength(3);
  expect(screen.getByRole("option", { name: /Revenue.*used in: this deck/ })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(session.deck.slides).toHaveLength(before);
});

it("finds by words, and Escape lets go one step at a time", async () => {
  const { ui } = await open();
  const search = screen.getByRole("searchbox");
  fireEvent.change(search, { target: { value: "costs" } });
  await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1));
  fireEvent.change(search, { target: { value: "nothing says this" } });
  await screen.findByText("No slides match.");
  fireEvent.keyDown(search, { key: "Escape" });
  await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3));
  fireEvent.keyDown(search, { key: "ArrowDown" });
  const list = screen.getByRole("listbox", { name: "Slides" });
  fireEvent.keyDown(list, { key: "x" });
  fireEvent.keyDown(list, { key: " " });
  expect(screen.getByRole("img", { name: /larger/ })).toBeTruthy();
  fireEvent.keyDown(list, { key: "Escape" });
  expect(screen.queryByRole("img", { name: /larger/ })).toBeNull();
  fireEvent.keyDown(list, { key: "Escape" });
  expect(screen.queryAllByRole("option", { selected: true })).toHaveLength(0);
  fireEvent.keyDown(list, { key: "Escape" });
  await waitFor(() => expect(ui.state.dialog).toBeNull());
});
