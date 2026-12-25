// Insert, Slides from another deck: what is chosen goes after the slide in front, through the open editor, as one step of its undo.

import { EditorSession } from "@kasten-slides/react";
import { DeckEngine } from "@kasten-slides/wasm";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, expect, it } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { kastenHost } from "../kasten-host";
import { useDecks } from "../store";
import { InsertSlidesHost } from "./InsertSlidesHost";
import { noteOpenDeck } from "./open-decks";
import { deckText, loadEngine } from "./test-decks";

beforeAll(loadEngine);
afterEach(cleanup);

it("puts the slide after the one in front, with one undo", async () => {
  const client = new MemoryVault({ "library/a.deck": deckText("Alpha", 2), "library/b.deck": deckText("Beta", 1) });
  useWorkspace.setState({ client, ready: true, toasts: [] });
  await useDecks.getState().load();
  const file = await client.deck("library/a.deck");
  const host = kastenHost(client, "library/a.deck", file.hash, () => {});
  const session = new EditorSession(DeckEngine.open(file.text), host);
  const forget = noteOpenDeck("library/a.deck", session);
  const ids = () => session.state.deck.slides.map((slide) => slide.id);
  const before = ids();
  render(<InsertSlidesHost path="library/a.deck" />);
  host.insertSlides!(before[0]!);
  const dialog = await screen.findByRole("dialog", { name: "Slides from another deck" });
  fireEvent.change(within(dialog).getByRole("searchbox"), { target: { value: "beta" } });
  await waitFor(() => expect(dialog.querySelectorAll(".sf-card")).toHaveLength(1), { timeout: 3000 });
  fireEvent.click(dialog.querySelector(".sf-card")!);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), { timeout: 3000 });
  expect(ids()).toHaveLength(3);
  expect([ids()[0], ids()[2]]).toEqual(before);
  session.undo();
  expect(ids()).toEqual(before);
  forget();
  session.dispose();
});
