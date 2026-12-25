// A deck's tab hidden and shown again, with the real editor in it: the keys go back to where the person was typing, not to the slide.

import { DeckEngine, loadSlides } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Activity } from "react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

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

const DECK = "decks/talk.deck";

beforeAll(async () => {
  mockReactFlow();
  await loadSlides(readFileSync(join(import.meta.dirname, "../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm")));
});
afterEach(() => {
  cleanup();
  resetDeckUi();
});

it("goes on with the speaker notes, with the caret where it was", async () => {
  const deck = DeckEngine.create("Talk", "Light", 1);
  const vault = new MemoryVault({ [DECK]: deck.save() });
  deck.dispose();
  const layout = initialLayout({ view: "slides", path: DECK });
  useWorkspace.setState({ ...derive(layout), notes: [], toasts: [], client: vault });
  const tab = (mode: "visible" | "hidden") => (
    <PaneContext.Provider value={layout.panes[0]!.id}>
      <button type="button">Its tab</button>
      <Activity mode={mode}>
        <DeckView path={DECK} />
      </Activity>
    </PaneContext.Provider>
  );
  const view = render(tab("visible"));
  const notes = () => view.container.querySelector<HTMLElement>(".ks-notes-text")!;
  // The notes start folded to a line, which opens them.
  const line = await waitFor(() => view.getByRole("button", { name: /notes/i, expanded: false }), { timeout: 30_000 });
  // It opens with the keys on the slide.
  await waitFor(() => expect(document.activeElement).toBe(view.container.querySelector(".ks-stage")));

  fireEvent.click(line);
  act(() => {
    notes().focus();
    notes().innerHTML = "<p>Say hello</p>";
    fireEvent.input(notes());
  });
  document.getSelection()!.collapse(notes().querySelector("p")!.firstChild, 3);
  view.rerender(tab("hidden"));
  // A click on a tab leaves the focus on it.
  view.getByRole("button", { name: "Its tab" }).focus();
  view.rerender(tab("visible"));
  await act(async () => {});

  expect(document.activeElement).toBe(notes());
  expect(notes().textContent).toBe("Say hello");
  expect(document.getSelection()!.anchorOffset).toBe(3);
  // They are the deck's too, not only the box's.
  await waitFor(async () => expect((await vault.deck(DECK)).text).toContain("Say hello"), { timeout: 5000 });
}, 60_000);
