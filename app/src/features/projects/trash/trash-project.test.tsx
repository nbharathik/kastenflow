// A project to the trash from the window: it says what goes before anything
// does, writes what is still being typed, takes the project whole, lets go of
// everything in it that is open, and Undo brings it all back.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useBoards } from "../../boards/store";
import { newDraft } from "../../workspace/drafts";
import { registerWriter } from "../../workspace/page/open-page";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { openPaths } from "../../workspace/tabs";
import { movePageToTrash, useTrashRequest } from "./request";
import TrashProject from "./TrashProject";

const PAGE = "projects/trip/_project.md";
const PLAN = "projects/trip/pages/plan.md";
const BOARD = "projects/trip/boards/map.canvas";
const DECK = "projects/trip/decks/talk.deck";
const SEED = {
  [PAGE]: "---\nid: 01TRIP\ntitle: Seaside trip\ntype: project\n---\nOur week.\n",
  [PLAN]: "---\nid: 01PLAN\ntitle: Plan\ntype: page\n---\nTrain at nine.\n",
  [BOARD]: '{"nodes":[],"edges":[]}',
  [DECK]: '{"format":"kasten-deck","formatVersion":1,"title":"Talk","slides":[]}\n',
  "library/packing.md": "---\nid: 01PACK\ntitle: Packing\ntype: page\nparent: 01PLAN\n---\nShoes.\n",
  "library/other.md": "---\nid: 01OTHER\ntitle: Other\ntype: page\n---\nStays.\n",
};

let vault: MemoryVault;
const state = () => useWorkspace.getState();
const open = () => openPaths(state().layout);

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault(SEED);
  useWorkspace.setState({ toasts: [], stack: [], stackOpen: false, recent: [] });
  await state().connect({ client: vault });
  await useBoards.getState().load();
});

afterEach(() => {
  cleanup();
  useTrashRequest.setState({ request: null });
});

/** Asks for the project's trash and shows the question. */
async function ask() {
  movePageToTrash({ path: PAGE });
  expect(useTrashRequest.getState().request).toEqual({ path: PAGE });
  const dialog = render(<TrashProject />);
  await screen.findByText("Seaside trip, 2 pages, 1 whiteboard and 1 deck go to the trash.");
  return dialog;
}

describe("moving a project to the trash", () => {
  it("says what goes, and Cancel, which has the focus, leaves everything", async () => {
    await ask();
    const cancel = screen.getByRole("button", { name: "Cancel" });
    expect(document.activeElement).toBe(cancel);
    fireEvent.click(cancel);
    expect(useTrashRequest.getState().request).toBeNull();
    expect(await vault.listTrash()).toEqual([]);
  });

  it("writes what is being typed, takes it whole, lets go of what is open in it, and Undo brings it back", async () => {
    const draft = newDraft({ kind: "page", title: "", project: "trip" });
    for (const path of [PLAN, BOARD, DECK, "library/packing.md", draft, "library/other.md"]) state().go({ view: "page", path }, "tab");
    state().openInStack(PLAN);
    let waiting = true;
    const stop = registerWriter({
      file: () => ({ path: PLAN, title: "Plan" }),
      flush: async () => {
        if (waiting) await vault.saveBody(PLAN, "Train at ten.\n", (await vault.read(PLAN)).hash);
        waiting = false;
      },
      unsaved: () => waiting,
    });
    await ask();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Move to trash" })));
    await waitFor(() => expect(useTrashRequest.getState().request).toBeNull());
    stop();
    expect(open()).toEqual(["library/other.md"]);
    expect(state().stack).toEqual([]);
    expect(state().notes.map((n) => n.path)).toEqual(["library/other.md"]);
    await waitFor(() => expect(useBoards.getState().list).toEqual([]));

    const toast = state().toasts.at(-1)!;
    expect(toast.text).toBe("Moved “Seaside trip”, with everything in it, to the trash");
    await act(async () => toast.action!.run());
    await waitFor(() => expect(state().notes).toHaveLength(4));
    expect((await vault.read(PLAN)).text).toContain("Train at ten.");
    expect((await vault.read("library/packing.md")).text).toBe(SEED["library/packing.md"]);
    await waitFor(() => expect(useBoards.getState().list.map((b) => b.path)).toEqual([BOARD]));
    expect((await vault.decks()).map((d) => d.path)).toEqual([DECK]);
  });

  it("gives the keyboard to the page in front when what had it is gone", async () => {
    render(
      <section className="kasten-pane is-focused">
        <div data-scroll-root>The page in front</div>
      </section>,
    );
    const dialog = await ask();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Move to trash" })));
    await waitFor(() => expect(useTrashRequest.getState().request).toBeNull());
    dialog.unmount();
    await waitFor(() => expect(document.activeElement?.textContent).toBe("The page in front"));
  });

  it("stays where it is while something in it cannot be saved, and says what", async () => {
    const stop = registerWriter({ file: () => ({ path: BOARD, title: "Route" }), flush: async () => {}, unsaved: () => true });
    await ask();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Move to trash" })));
    await waitFor(() => expect(useTrashRequest.getState().request).toBeNull());
    stop();
    expect(await vault.listTrash()).toEqual([]);
    expect(state().toasts.at(-1)!.text).toContain("Route");
  });
});
