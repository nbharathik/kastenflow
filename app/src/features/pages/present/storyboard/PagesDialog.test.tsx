// A talk from a project: its pages and their sections are chosen, then one storyboard over all of them opens, and the deck made from it keeps each
// slide in step with its own page.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { DeckEngine, loadSlides } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { useDecks } from "../../../slides/store";
import { MemoryVault } from "../../../workspace/preview/memory-vault";
import { useWorkspace } from "../../../workspace/store";
import { derive } from "../../../workspace/store-layout";
import { initialLayout } from "../../../workspace/tabs";
import { StoryboardHost } from "./StoryboardDialog";
import { useStoryboard } from "./state";

beforeAll(async () => {
  await loadSlides(await readFile(join(import.meta.dirname, "../../../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm")));
});

const SEED = {
  "projects/trip/_project.md": "---\ntitle: Trip\ntype: project\n---\n",
  "projects/trip/pages/plan.md": "---\ntitle: Plan\n---\nWhere we go.\n\n## Days\n\n- two\n\n## Food\n\n- fish\n",
  "projects/trip/pages/costs.md": "---\ntitle: Costs\n---\n## Bed\n\n- 40 a night\n",
  "library/other.md": "---\ntitle: Other\n---\nNot of the trip.\n",
};
let vault: MemoryVault;

beforeEach(async () => {
  vault = new MemoryVault(SEED);
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), recent: [], toasts: [], openPath: vi.fn() });
  useDecks.setState({ list: [], loaded: false });
  useStoryboard.setState({ request: null, choosing: null });
  render(<StoryboardHost />);
  act(() => useStoryboard.getState().choose(useWorkspace.getState().notes.find((n) => n.path === "projects/trip/_project.md")!));
});
afterEach(cleanup);

const pages = () => screen.getByRole("grid", { name: "Pages of the project" });
const tick = (name: string) => fireEvent.click(within(pages()).getByRole("checkbox", { name: `Pick ${name}` }));
const sections = () => within(screen.getByRole("grid", { name: "Sections of the pages" })).getAllByRole("checkbox").map((box) => box.getAttribute("aria-label")!.slice("Pick ".length));
const next = () => fireEvent.click(screen.getByRole("button", { name: "Next" }));

describe("choosing pages", () => {
  it("lists the project's own pages, and shows the sections of the ones that are ticked with a count of slides", async () => {
    expect(within(pages()).queryByText("Other")).toBeNull();
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
    tick("Plan");
    await waitFor(() => expect(sections()).toEqual(["Before the first heading", "Days", "Food"]));
    tick("Costs");
    await screen.findByText(/^5 slides, one to open each page/);
    // A search hides pages and unticks none.
    fireEvent.change(screen.getByLabelText("Find a page in Trip"), { target: { value: "cos" } });
    expect(within(pages()).queryByText("Plan")).toBeNull();
    expect(screen.getByText(/^5 slides/)).toBeTruthy();
  });

  it("opens one storyboard over the sections that stay ticked, and the deck keeps each slide in step with its own page", async () => {
    tick("Plan");
    await waitFor(() => expect(sections()).toHaveLength(3));
    tick("Costs");
    await waitFor(() => expect(sections()).toHaveLength(4));
    fireEvent.click(within(screen.getByRole("grid", { name: "Sections of the pages" })).getByRole("checkbox", { name: "Pick Food" }));
    await screen.findByText(/^4 slides/);
    next();
    const dialog = screen.getByRole("dialog", { name: "Make a talk from pages" });
    const titles = within(dialog).getAllByRole("textbox", { name: /^Title of slide/ }).map((field) => (field as HTMLInputElement).value);
    expect([...titles].sort()).toEqual(["Bed", "Costs", "Days", "Plan"]);
    expect((within(dialog).getByRole("textbox", { name: "Name of the deck" }) as HTMLInputElement).value).toBe("Trip");
    await act(async () => void fireEvent.click(within(dialog).getByRole("button", { name: "Make the deck" })));
    await waitFor(async () => expect(await vault.decks()).toHaveLength(1));
    const deck = DeckEngine.open((await vault.deck("projects/trip/decks/trip.deck")).text).deck;
    const kept = deck.slides.flatMap((slide) => slide.elements).flatMap((element) => (element.source?.sync ? [`${element.source.page} ${element.source.section}`] : []));
    expect(kept.sort()).toEqual(["projects/trip/pages/costs.md Bed", "projects/trip/pages/plan.md Days"]);
    for (const [path, text] of Object.entries(SEED)) expect((await vault.read(path)).text).toBe(text);
  });
});
