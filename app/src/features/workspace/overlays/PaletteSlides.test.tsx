// Ctrl+K finds decks by name, and slides by their words after them.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { deckUi } from "../../slides/deck-ui";
import { useDecks } from "../../slides/store";
import { MemoryVault } from "../preview/memory-vault";
import { derive } from "../store-layout";
import { useWorkspace } from "../store";
import { initialLayout } from "../tabs";
import { Palette } from "./Palette";

const slide = (id: string, words: string) => ({ id, elements: [{ id: `${id}-t`, type: "text", placeholder: "title", x: 0, y: 0, w: 1, h: 1, text: { paragraphs: [{ runs: [{ t: words }] }] } }] });

beforeEach(async () => {
  localStorage.clear();
  const vault = new MemoryVault({ "library/k.deck": JSON.stringify({ format: "kasten-deck", formatVersion: 1, id: "d", title: "Kiln talk", size: { w: 1280, h: 720 }, theme: {}, slides: [slide("s-1", "Opening"), slide("s-2", "Kiln repairs")] }) });
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], recent: [], toasts: [], openPath: vi.fn() });
  await useDecks.getState().load();
});
afterEach(cleanup);

const type = (text: string) => fireEvent.change(screen.getByRole("textbox", { name: "Search" }), { target: { value: text } });

it("shows the deck, then the slide, and opens the deck there", async () => {
  render(<Palette />);
  type("kiln");
  expect(screen.getByRole("option", { name: /Kiln talk/ })).toBeTruthy();
  const row = await screen.findByRole("option", { name: /slide 2 in Kiln talk/ });
  const rows = screen.getAllByRole("option");
  expect(rows.indexOf(row)).toBeGreaterThan(rows.indexOf(screen.getByRole("option", { name: /^Kiln talkDeck/ })));
  fireEvent.click(row);
  await waitFor(() => expect(useWorkspace.getState().openPath).toHaveBeenCalledWith("library/k.deck", "here"));
  expect(deckUi("library/k.deck")?.slideId).toBe("s-2");
});

it("still finds pages where slides cannot be searched", async () => {
  vi.spyOn(useWorkspace.getState().client!, "searchSlides").mockRejectedValue(new Error("no index"));
  render(<Palette />);
  type("kiln talk");
  expect(await screen.findByRole("option", { name: /^Kiln talkDeck/ })).toBeTruthy();
});
