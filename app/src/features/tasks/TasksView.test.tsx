import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dayFrom } from "../../lib/dates";
import { useTaskRows } from "../dashboard/task-rows";
import { journalPath } from "../journal/day-path";
import { useTags } from "../tags/store";
import { useFlags } from "../workspace/flags";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { Tasks } from "./TasksView";

const TODAY = dayFrom(0);
const SEED = {
  "projects/trip/_project.md": "---\ntitle: Seaside trip\ntype: project\n---\n- [ ] Book flights [[" + dayFrom(-2) + "]]\n",
  "projects/trip/pages/packing.md": "---\ntitle: Packing\n---\n- [ ] Adapters [[" + TODAY + "]]\n- [x] Passport\n",
  "library/misc.md": "---\ntitle: Misc\n---\n- [ ] Fix the bike\n",
  "tags/task.yaml": "name: task\ncolor: green\nproperties:\n  - {key: status, type: select, options: [Todo, Doing, Done]}\nviews:\n  - {name: Board, type: kanban, group_by: status}\n",
  "projects/trip/pages/hotel.md": "---\ntitle: Book the hotel\ntags: [task]\nprops:\n  status: Doing\n---\n",
  "library/garden.md": "---\ntitle: Weed the garden\ntags: [task]\nprops:\n  status: Todo\n---\n",
};

beforeEach(async () => {
  localStorage.clear();
  useFlags.setState({ on: [] });
  useTaskRows.setState({ rows: null });
  useTags.setState({ schemas: null });
  await useWorkspace.getState().connect({ client: new MemoryVault(SEED) });
});
afterEach(cleanup);

/** The tasks shown, by their checkboxes' names. */
const shown = () => screen.queryAllByRole("checkbox", { name: /^Pick / }).map((box) => box.getAttribute("aria-label")!.slice("Pick ".length));
const task = (name: string) => screen.findByRole("checkbox", { name: `Pick ${name}` });
const rowOf = (name: string) => screen.getByRole("checkbox", { name: `Pick ${name}` }).closest<HTMLElement>("[data-row]")!;
const tab = (name: string) => fireEvent.pointerDown(screen.getByRole("tab", { name }), { button: 0 }) && fireEvent.click(screen.getByRole("tab", { name }));
/** Picks a choice of a filter; null where the view has only one, whose choices open at once. */
async function filterBy(filter: string | null, choice: string) {
  fireEvent.click(screen.getByRole("button", { name: "Filter" }));
  if (filter) fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(`^${filter}`) }));
  fireEvent.click(await screen.findByRole("option", { name: new RegExp(choice) }));
}
const text = async (path: string) => (await useWorkspace.getState().client!.read(path).catch(() => null))?.text ?? "";

describe("Tasks", () => {
  it("shows to-dos and task pages, narrows them by place, day and words, and groups them by project", async () => {
    render(<Tasks />);
    await task("Fix the bike");
    expect(shown().sort()).toEqual(["Adapters", "Book flights", "Book the hotel", "Fix the bike", "Weed the garden"]);
    await filterBy("Where", "Seaside trip");
    expect(shown().sort()).toEqual(["Adapters", "Book flights", "Book the hotel"]);
    await filterBy("Day", "Overdue");
    expect(shown()).toEqual(["Book flights"]);
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(shown()).toHaveLength(5);
    fireEvent.keyDown(document.body, { key: "/" });
    fireEvent.change(await screen.findByRole("combobox", { name: "Find a task" }), { target: { value: "adapt" } });
    expect(shown()).toEqual(["Adapters"]);
    fireEvent.change(screen.getByRole("combobox", { name: "Find a task" }), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: /Project/ }));
    expect(screen.getByRole("rowgroup", { name: "Seaside trip" })).toBeTruthy();
    expect(screen.getByRole("rowgroup", { name: "Other pages" })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("kasten.tasks.view")!).by).toBe("project");
  });

  it("shows everything when the place saved is gone", async () => {
    localStorage.setItem("kasten.tasks.view", JSON.stringify({ filter: { where: "project:gone" } }));
    render(<Tasks />);
    await task("Fix the bike");
    expect(shown()).toHaveLength(5);
    expect(screen.queryByRole("group", { name: "Filters that are on" })).toBeNull();
  });

  it("shows a to-do as written, dashes and pluses included", async () => {
    await useWorkspace.getState().connect({ client: new MemoryVault({ "library/misc.md": "---\ntitle: Misc\n---\n- [ ] Pack snacks - fruit + nuts\n" }) });
    render(<Tasks />);
    expect(await task("Pack snacks - fruit + nuts")).toBeTruthy();
    expect(screen.getByText("Pack snacks - fruit + nuts")).toBeTruthy();
  });

  it("shows #task notes as a board, in one place or everywhere", async () => {
    localStorage.setItem("kasten.tasks.view", JSON.stringify({ mode: "board" }));
    render(<Tasks />);
    await expect.poll(() => document.body.textContent).toContain("Weed the garden");
    await expect.poll(() => document.body.textContent).toContain("Book the hotel");
    await filterBy(null, "Seaside trip");
    await expect.poll(() => document.body.textContent).not.toContain("Weed the garden");
    expect(document.body.textContent).toContain("Book the hotel");
  });

  it("adds a to-do to today's journal with its day, or to the project chosen", async () => {
    render(<Tasks />);
    await task("Fix the bike");
    const add = (group: string) => screen.getByRole("textbox", { name: `Add a to-do in ${group}` });
    const start = (group: string) => fireEvent.click(screen.getByRole("button", { name: `New to-do in ${group}` }));
    expect(screen.queryByRole("textbox")).toBeNull();
    start("No day");
    expect(document.activeElement).toBe(add("No day"));
    fireEvent.change(add("No day"), { target: { value: "Call the plumber tomorrow" } });
    expect(within(add("No day").closest("form")!).getByText("Tomorrow")).toBeTruthy();
    await act(async () => fireEvent.submit(add("No day").closest("form")!));
    await expect.poll(() => text(journalPath(TODAY))).toContain(`- [ ] Call the plumber @${dayFrom(1)}`);

    await filterBy("Where", "Seaside trip");
    start("Today");
    fireEvent.change(add("Today"), { target: { value: "Buy sunscreen" } });
    await act(async () => fireEvent.submit(add("Today").closest("form")!));
    await expect.poll(() => text("projects/trip/_project.md")).toContain(`- [ ] Buy sunscreen @${TODAY}`);
  });

  it("opens one line to type in at a time, and only one with words in it stays", async () => {
    render(<Tasks />);
    await task("Fix the bike");
    const lines = () => screen.queryAllByRole("textbox").map((el) => el.getAttribute("aria-label"));
    const start = (group: string) => fireEvent.click(screen.getByRole("button", { name: `New to-do in ${group}` }));
    start("Today");
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
    expect(lines()).toEqual([]);
    expect(document.activeElement).toBe(screen.getByRole("grid", { name: "Tasks" }));
    start("Today");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Call Mara" } });
    start("No day");
    expect(lines()).toEqual(["Add a to-do in Today", "Add a to-do in No day"]);
    // The window here never says that it has the focus.
    const focus = vi.spyOn(document, "hasFocus").mockReturnValue(true);
    act(() => screen.getByRole<HTMLInputElement>("textbox", { name: "Add a to-do in No day" }).blur());
    focus.mockRestore();
    expect(lines()).toEqual(["Add a to-do in Today"]);
    // A folded group opens for it.
    fireEvent.click(screen.getByRole("button", { name: /^No day/, expanded: true }));
    start("No day");
    expect(screen.getByRole("button", { name: /^No day/, expanded: true })).toBeTruthy();
    expect(lines()).toHaveLength(2);
  });

  it("moves with the arrows and ticks with Space", async () => {
    render(<Tasks />);
    await task("Fix the bike");
    const list = screen.getByRole("grid", { name: "Tasks" });
    act(() => list.focus());
    fireEvent.keyDown(list, { key: "End" });
    expect(document.querySelector("[data-row][data-current]")).toBe(rowOf(shown().at(-1)!));
    for (let i = 0; i < 9 && !rowOf("Fix the bike").hasAttribute("data-current"); i++) fireEvent.keyDown(list, { key: "ArrowUp" });
    fireEvent.keyDown(list, { key: " " });
    await expect.poll(() => text("library/misc.md")).toContain("- [x] Fix the bike");
    tab("Done");
    await expect.poll(() => shown().sort(), { timeout: 5_000 }).toEqual(["Fix the bike", "Passport"]);
  });

  it("shows a task beside the list, and goes on to the next", async () => {
    render(<Tasks />);
    await task("Fix the bike");
    const list = screen.getByRole("grid", { name: "Tasks" });
    act(() => list.focus());
    fireEvent.keyDown(list, { key: "Home" });
    fireEvent.keyDown(list, { key: "ArrowRight" });
    const peek = await screen.findByRole("complementary", { name: `Beside the list: ${shown()[0]}` });
    expect(within(peek).getByText("1 of 5")).toBeTruthy();
    fireEvent.click(within(peek).getByRole("button", { name: "The one below" }));
    expect(await screen.findByRole("complementary", { name: `Beside the list: ${shown()[1]}` })).toBeTruthy();
  });
});
