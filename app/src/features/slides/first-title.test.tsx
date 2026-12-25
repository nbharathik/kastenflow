// A new deck takes its name from its first title. The tab may be closed before that title is saved: the name still reaches the file and the
// Slides home.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { EditorSession } from "@kasten-slides/react";
import { loadSlides } from "@kasten-slides/wasm";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import type { VaultClient } from "../../lib/vault/types";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { DeckView } from "./DeckView";
import { resetDeckUi } from "./deck-ui";
import { makeChosen, makeDeck } from "./make-deck";
import { SlidesHome } from "./SlidesHome";
import { useDecks } from "./store";

vi.mock("./AiTab", () => ({ AiTab: () => null }));

let vault: MemoryVault;
let client: VaultClient;

beforeAll(async () => {
  await loadSlides(await readFile(join(import.meta.dirname, "../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm")));
});
beforeEach(() => {
  localStorage.clear();
  vault = new MemoryVault({});
  client = vault as unknown as VaultClient;
  useWorkspace.setState({ client, notes: [], toasts: [] });
});
afterEach(() => {
  cleanup();
  resetDeckUi();
});

it("a deck whose tab is closed before its first title is saved keeps that name, and the home shows it", async () => {
  const path = await makeDeck(client, { template: "Light", examples: false });
  let release = () => {};
  const save = vault.saveDeck.bind(vault);
  const saveDeck = vi.spyOn(vault, "saveDeck").mockImplementation(async (...args) => {
    await new Promise<void>((resolve) => (release = resolve));
    return save(...args);
  });
  const tab = render(<DeckView path={path} />);
  const session = await waitFor(() => {
    const open = (window as unknown as { __ks?: { session: EditorSession } }).__ks?.session;
    expect(open).toBeTruthy();
    return open!;
  });
  const slide = session.state.deck.slides[0]!;
  const title = slide.elements.find((element) => element.type === "text" && element.placeholder === "title");
  if (title?.type !== "text") throw new Error("The first slide has no title");
  act(() => session.run(() => session.core.apply("set_rich_text", { slide: slide.id, id: title.id, text: { ...title.text, paragraphs: [{ runs: [{ t: "Why search fails" }] }] } })));
  expect(session.state.saving.status).not.toBe("saved");

  tab.unmount();
  await waitFor(() => expect(saveDeck).toHaveBeenCalled());
  render(<SlidesHome />);
  release();

  await waitFor(() => expect(useDecks.getState().list[0]?.title).toBe("Why search fails"));
  expect(JSON.parse((await vault.deck(path)).text).title).toBe("Why search fails");
  expect((await screen.findAllByText("Why search fails")).length).toBeGreaterThan(0);
});

it("a new deck from a built-in design starts from the brand kit of its project; one from an own template keeps its look", async () => {
  const kit = JSON.stringify({ format: "kasten-brand", formatVersion: 1, name: "Acme", colors: { accent1: "#0b5cad" } });
  const brandKit = vi.fn(async () => ({ path: "templates/brand/x.brand", project: "trip", text: kit, hash: "h", modified: 1 }));
  client = Object.assign(vault, { brandKit }) as unknown as VaultClient;
  await vault.create({ kind: "project", title: "Trip", date: "2026-10-01" });
  const accent = async (path: string) => JSON.parse((await vault.deck(path)).text).theme.colors.accent1 as string;

  const design = { design: "Pitch", size: { w: 960, h: 540 } };
  expect(await accent(await makeChosen(client, { title: "Branded", project: "trip", from: design, examples: true }))).toBe("#0b5cad");
  expect(brandKit).toHaveBeenLastCalledWith("trip");
  expect(await accent(await makeDeck(client, { template: "Light", examples: false }))).toBe("#0b5cad");

  const own = await makeDeck(client, { title: "Own", template: "Pitch", examples: true });
  brandKit.mockClear();
  await makeChosen(client, { title: "Mine", project: null, from: { template: own }, examples: true });
  expect(brandKit).not.toHaveBeenCalled();
});
