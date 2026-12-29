// Four decks in tabs of one pane, with the real editor in each. Whichever tab is let go, because it was closed or because newer ones took its
// place, what was being typed there is in its file.

import { DeckEngine, loadSlides } from "@kasten-slides/wasm";
import type { EditorSession } from "@kasten-slides/react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import { KeepAlive } from "../../shell/KeepAlive";
import { mockReactFlow } from "../boards/canvas/test/flow-mocks";
import { PaneContext } from "../workspace/pane-context";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { DeckView } from "./DeckView";
import { resetDeckUi } from "./deck-ui";

// The assistant tab is the chat's, and none of what is tested here.
vi.mock("./AiTab", () => ({ AiTab: () => null }));

const DECKS = ["one", "two", "three", "four"].map((name) => ({ id: name, path: `decks/${name}.deck`, words: `Typed in ${name}` }));

beforeAll(async () => {
  mockReactFlow();
  await loadSlides(readFileSync(join(import.meta.dirname, "../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm")));
});
afterEach(() => {
  cleanup();
  resetDeckUi();
});

/** Opens the four decks one after another, and leaves a box on the slide of each open with words just typed in it. */
async function openAll(keep: number) {
  const files = DECKS.map(({ path }) => {
    const deck = DeckEngine.create("Talk", "Light", 1);
    const text = deck.save();
    deck.dispose();
    return [path, text] as const;
  });
  const vault = new MemoryVault(Object.fromEntries(files));
  const layout = initialLayout({ view: "slides", path: DECKS[0]!.path });
  useWorkspace.setState({ ...derive(layout), notes: [], toasts: [], client: vault });
  const pane = (active: string, open = DECKS) => (
    <PaneContext.Provider value={layout.panes[0]!.id}>
      <KeepAlive items={open} active={active} keep={keep} canKeep={() => true} render={(deck) => <div data-deck={deck.id}><DeckView path={deck.path} /></div>} />
    </PaneContext.Provider>
  );
  const view = render(pane(DECKS[0]!.id));
  const box = (id: string) => view.container.querySelector<HTMLElement>(`[data-deck="${id}"] .ks-stage [contenteditable="true"]`);
  const session = () => (window as unknown as { __ks?: { session: EditorSession } }).__ks?.session;
  let before: EditorSession | undefined;
  const type = async (deck: (typeof DECKS)[number]) => {
    view.rerender(pane(deck.id));
    await waitFor(() => expect(session() && session() !== before).toBe(true), { timeout: 30_000 });
    const mine = (before = session()!);
    act(() => mine.startEditing(mine.slide.elements[0]!.id));
    await waitFor(() => expect(box(deck.id)).toBeTruthy());
    act(() => {
      box(deck.id)!.innerHTML = `<p>${deck.words}</p>`;
      fireEvent.input(box(deck.id)!);
    });
  };
  const there = () => DECKS.filter(({ id }) => view.container.querySelector(`[data-deck="${id}"]`)).map(({ id }) => id);
  const saved = (deck: (typeof DECKS)[number]) => waitFor(async () => expect((await vault.deck(deck.path)).text).toContain(deck.words), { timeout: 5000 });
  return { view, pane, type, there, saved };
}

it.each(DECKS)("writes the words open in $id when its tab is closed", async (closed) => {
  const { view, pane, type, there, saved } = await openAll(4);
  for (const deck of DECKS) await type(deck);
  expect(there()).toHaveLength(4);
  const left = DECKS.filter((deck) => deck !== closed);
  view.rerender(pane(left.at(-1)!.id, left));
  expect(there()).toEqual(left.map(({ id }) => id));
  await saved(closed);
}, 90_000);

it("writes the words open in each deck that makes room for a newer one", async () => {
  const { type, there, saved } = await openAll(1);
  await type(DECKS[0]!);
  await type(DECKS[1]!);
  await type(DECKS[2]!);
  expect(there()).toEqual(["two", "three"]);
  await saved(DECKS[0]!);
  await type(DECKS[3]!);
  expect(there()).toEqual(["three", "four"]);
  await saved(DECKS[1]!);
}, 90_000);
