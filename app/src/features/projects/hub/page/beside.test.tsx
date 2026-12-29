// A project beside the list, going through the projects, and opening one as it
// was left, over a vault in memory.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { dayFrom } from "../../../../lib/dates";
import { useTaskRows } from "../../../dashboard/task-rows";
import { MemoryVault } from "../../../workspace/preview/memory-vault";
import { useRevision } from "../../../workspace/revision";
import { useWorkspace } from "../../../workspace/store";
import { undoLast } from "../../../workspace/undo";
import { LET_GO_MS, openAsLeft, rememberTabs, tabsLeft } from "./left-tabs";
import { ProjectPeek } from "./peek/ProjectPeek";
import { GoThrough } from "./through/GoThrough";
import { useProjectItems } from "./use-items";

const TRIP = "projects/trip/_project.md";
const PLAN = "projects/trip/pages/plan.md";
const ROUTE = "projects/trip/pages/route.md";
const PAPER = "projects/paper/_project.md";
const SEED = {
  [TRIP]: "---\nid: 01TRIP\ntitle: Trip\ntype: project\ncustom: kept\n---\nA trip.\n",
  [PLAN]: "---\nid: 01PLAN\ntitle: Plan\n---\nThe harbour first.\n\n- [ ] Buy a map\n- [ ] Pack\n",
  [ROUTE]: "---\nid: 01ROUTE\ntitle: Route\n---\nBy train.\n",
  [PAPER]: "---\nid: 01PAPER\ntitle: Paper\ntype: project\n---\nA paper.\n",
};
let vault: MemoryVault;
const state = () => useWorkspace.getState();
const text = async (path: string) => (await vault.read(path)).text;
const toasts = () => state().toasts.map((t) => t.text);

function Beside() {
  const { items } = useProjectItems();
  const [at, setAt] = useState(0);
  const item = items?.[at];
  return (
    <>
      <button type="button" onClick={() => setAt((n) => n + 1)}>
        List
      </button>
      {item && <ProjectPeek item={item} onClose={() => {}} />}
    </>
  );
}
function Through({ onClose }: { onClose(): void }) {
  const { items } = useProjectItems();
  return items ? <GoThrough items={items} onClose={onClose} /> : null;
}

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault(SEED);
  useTaskRows.setState({ rows: null });
  useWorkspace.setState({ place: { view: "home" }, back: [], forward: [], toasts: [] });
  await state().connect({ client: vault });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const beside = (title: string) => screen.findByRole("complementary", { name: `Beside: ${title}` });

test("beside the list a project shows its steps, ticks and adds them, and follows without taking the focus", async () => {
  render(<Beside />);
  const list = screen.getByRole("button", { name: "List" });
  list.focus();
  // Projects come by title: Paper first, which has nothing to do.
  expect(within(await beside("Paper")).queryByRole("list")).toBeNull();
  fireEvent.click(list);
  const trip = await beside("Trip");
  expect(document.activeElement).toBe(list);
  await within(trip).findByRole("button", { name: "Buy a map" });
  fireEvent.click(within(trip).getByRole("button", { name: /Tick “Buy a map”/ }));
  await waitFor(async () => expect(await text(PLAN)).toContain("- [x] Buy a map"));
  const add = within(trip).getByRole("textbox", { name: "Add a next step to “Trip”" });
  fireEvent.change(add, { target: { value: "Call the hotel" } });
  fireEvent.keyDown(add, { key: "Enter" });
  await within(trip).findByRole("button", { name: "Call the hotel" });
  expect(await text(TRIP)).toContain("- [ ] Call the hotel");
});

test("a sentence is written under Updates and one Undo takes it back", async () => {
  render(<Beside />);
  fireEvent.click(screen.getByRole("button", { name: "List" }));
  const trip = await beside("Trip");
  const before = await text(TRIP);
  fireEvent.click(within(trip).getByRole("button", { name: "Say how it stands" }));
  fireEvent.click(within(trip).getByRole("radio", { name: "At risk" }));
  const field = within(trip).getByRole("textbox", { name: /in one sentence/ });
  fireEvent.change(field, { target: { value: "No tickets yet" } });
  fireEvent.submit(field.closest("form")!);
  await waitFor(async () => expect(await text(TRIP)).toMatch(/## Updates\s+.*No tickets yet/s));
  // The vault tells the window that a page changed.
  act(() => useRevision.setState(({ revision }) => ({ revision: { ...revision, notes: revision.notes + 1, all: revision.all + 1 } })));
  await waitFor(() => expect(trip.querySelector(".kasten-standing-words")?.textContent ?? "").toContain("No tickets yet"));
  expect(await text(TRIP)).toContain("custom: kept");
  await act(() => undoLast());
  const plain = (s: string) => s.replace(/^updated:.*\n/m, "").trimEnd();
  await waitFor(async () => expect(plain(await text(TRIP))).toBe(plain(before)));
});

test("Enter goes through the projects; what was answered is kept when it is left half-way", async () => {
  const onClose = vi.fn();
  render(<Through onClose={onClose} />);
  const dialog = await screen.findByRole("dialog", { name: "Go through your projects" });
  expect(within(dialog).getByRole("heading", { name: "Paper" })).toBeTruthy();
  const still = within(dialog).getByRole("button", { name: "Still active" });
  expect(document.activeElement).toBe(still);
  fireEvent.click(still);
  const step = within(dialog).getByRole("textbox", { name: "Add a next step to “Paper”" });
  fireEvent.change(step, { target: { value: "Write the start" } });
  fireEvent.keyDown(step, { key: "Enter" });
  await waitFor(async () => expect(await text(PAPER)).toContain("- [ ] Write the start"));
  fireEvent.keyDown(step, { key: "Enter" });
  const day = await within(dialog).findByRole("combobox", { name: "Deadline of “Paper”" });
  fireEvent.keyDown(day, { key: "Enter" });
  const word = await within(dialog).findByRole("textbox", { name: /in one sentence/ });
  fireEvent.submit(word.closest("form")!);
  await within(dialog).findByRole("heading", { name: "Trip" });
  expect(await text(PAPER)).toContain(`last_review: ${dayFrom(0)}`);
  // The second one is paused by its key, and that ends it.
  fireEvent.keyDown(document.activeElement!, { key: "p" });
  const why = within(dialog).getByRole("textbox", { name: "What it waits for" });
  fireEvent.change(why, { target: { value: "Under review" } });
  fireEvent.submit(why.closest("form")!);
  await within(dialog).findByRole("heading", { name: "That is all of them" });
  expect(await text(TRIP)).toContain("status: Paused");
  expect(await text(TRIP)).toContain("paused_for: Under review");
  expect(within(dialog).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["2 projects reviewed", "1 paused", "1 step added"]);
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  expect(onClose).toHaveBeenCalled();
});

test("a skipped project is not marked as reviewed", async () => {
  render(<Through onClose={() => {}} />);
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Skip" }));
  fireEvent.click(within(dialog).getByRole("button", { name: "Skip" }));
  await within(dialog).findByText("None marked as reviewed");
  expect(await text(PAPER)).not.toContain("last_review");
});

test("a project opens with the tabs it was left with, and says what is gone", async () => {
  const stop = rememberTabs();
  const close = () => {
    const pane = state().layout.panes[0]!;
    state().closeTab(pane.id, pane.active);
  };
  act(() => {
    state().openPath(PLAN, "tab");
    state().openPath(ROUTE, "tab");
    close();
    close();
  });
  expect(tabsLeft("trip").map((t) => t.place.path)).toEqual([PLAN, ROUTE]);
  await act(async () => void (await state().trash(ROUTE)));
  act(() => void openAsLeft({ folder: "trip", title: "Trip" }));
  expect(state().layout.panes[0]!.tabs.map((t) => t.place.path)).toContain(PLAN);
  expect(toasts().at(-1)).toBe("Opened “Trip” as you left it. 1 tab is no longer there");
  stop();
});

test("a tab closed while the project stays open is let go of after a while", () => {
  vi.useFakeTimers();
  const stop = rememberTabs();
  state().openPath(PLAN, "tab");
  state().openPath(ROUTE, "tab");
  const pane = state().layout.panes[0]!;
  state().closeTab(pane.id, pane.active);
  expect(tabsLeft("trip")).toHaveLength(2);
  vi.advanceTimersByTime(LET_GO_MS + 1);
  expect(tabsLeft("trip").map((t) => t.place.path)).toEqual([PLAN]);
  stop();
});
