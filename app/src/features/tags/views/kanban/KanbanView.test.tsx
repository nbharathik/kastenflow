import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "../../../workspace/preview/memory-vault";
import { Toasts } from "../../../workspace/overlays/Toasts";
import { useWorkspace } from "../../../workspace/store";
import { useTags } from "../../store";
import { TagDatabase } from "../../TagDatabase";
import { fakeBatch } from "../table/select-testing";
import { KEY_PAUSE } from "./use-moves";

const TASK = [
  "name: task",
  "color: green",
  "properties:",
  "  - {key: status, type: select, options: [Todo, Doing, Done]}",
  "  - {key: due, type: date}",
  "  - {key: priority, type: select, options: [Low, Medium, High]}",
  "views:",
  "  - {name: Board, type: kanban, group_by: status}",
  "  - {name: All, type: table}",
  "",
].join("\n");

const note = (title: string, props: string, body = `${title}.`) => `---\nid: ${title.toLowerCase().replaceAll(" ", "-")}\ntitle: ${title}\ntags: [task]\n${props ? `props:\n${props}` : ""}---\n${body}\n`;

const MEETING = "name: meeting\nproperties:\n  - {key: date, type: date, hint: When it is}\n  - {key: attendees, type: multi_select}\nviews:\n  - {name: Board, type: kanban}\n";

const SEED = {
  "tags/task.yaml": TASK,
  "tags/meeting.yaml": MEETING,
  "library/intro.md": note("Write intro", "  status: Doing\n  due: 2026-10-02\n  priority: High\n", "A first draft of the introduction."),
  "library/flights.md": note("Book flights", "  status: Todo\n"),
  "library/budget.md": note("Plan budget", "  status: Done\n"),
  "library/loose.md": note("Loose end", ""),
  "library/stuck.md": note("Stuck thing", "  status: Blocked\n"),
};

let vault: MemoryVault;
const text = async (path: string) => (await vault.read(path)).text;
const board = () => document.querySelector<HTMLElement>(".kasten-kanban")!;
const list = () => within(board()).getByRole("grid", { name: "Board of #task" });
const column = (label: string) => within(board()).getByRole("rowgroup", { name: label });
const titlesIn = (label: string) => [...column(label).querySelectorAll("[data-card]")].map((card) => card.getAttribute("aria-label"));
const card = (title: string) => screen.getByRole("row", { name: title });
const columnOf = (el: Element | null) => el?.closest("[data-column]")?.getAttribute("aria-label");
/** The card the keys are on. */
const current = () => document.getElementById(list().getAttribute("aria-activedescendant")!);
const press = (key: string, init: KeyboardEventInit = {}) => act(async () => void fireEvent.keyDown(list(), { key, ...init }));
const views = async () => (await vault.tagSchemas()).find((s) => s.name === "task")!.views;
/** Chooses from a column's menu, through its submenu where `inside` is given. */
async function choose(label: string, inside?: string) {
  await act(async () => fireEvent.click(within(column("Doing")).getByRole("button", { name: "More for Doing" })));
  await act(async () => fireEvent.click(await screen.findByText(label)));
  if (inside) await act(async () => fireEvent.click(within(await screen.findByRole("menu", { name: label })).getByText(inside)));
}

/** Presses a card, carries it over `over` (a few pixels on) and lets go there. */
async function drag(from: HTMLElement, over: HTMLElement, check?: () => void) {
  fireEvent.pointerDown(from, { button: 0, buttons: 1, pointerId: 7, clientX: 20, clientY: 20 });
  fireEvent.pointerMove(over, { buttons: 1, pointerId: 7, clientX: 60, clientY: 90 });
  check?.();
  await act(async () => fireEvent.pointerUp(over, { button: 0, pointerId: 7, clientX: 60, clientY: 90 }));
}

async function open(tag = "task", more: Record<string, string> = {}) {
  vault = new MemoryVault({ ...SEED, ...more });
  useWorkspace.setState({ place: { view: "tags" }, toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  await useTags.getState().load();
  render(
    <>
      <TagDatabase tag={tag} />
      <Toasts />
    </>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-09-30T12:00:00Z"));
  localStorage.clear();
  useTags.setState({ schemas: null });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Kanban board", () => {
  it("shows a column per option with its count, notes without one first and odd values last", async () => {
    await open();
    const columns = within(board()).getAllByRole("rowgroup");
    expect(columns.map((c) => c.getAttribute("aria-label"))).toEqual(["No status", "Todo", "Doing", "Done", "Blocked"]);
    expect(columns.map((c) => c.querySelector(".kasten-kanban-count")?.textContent)).toEqual(["1", "1", "1", "1", "1"]);
    expect(titlesIn("Doing")).toEqual(["Write intro"]);
    expect(titlesIn("No status")).toEqual(["Loose end"]);
    // The card: its title and a quiet line for each property shown, and no first lines.
    const intro = card("Write intro");
    expect(intro.textContent).not.toContain("A first draft");
    const lines = [...intro.querySelectorAll(".kasten-kanban-value")].map((line) => line.textContent);
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe("High");
    // How far a status is shows as its mark.
    expect(column("Doing").querySelector("[data-status]")?.getAttribute("data-status")).toBe("doing");
    expect(column("Blocked").querySelector("[data-status]")).toBeNull();
    // Empty columns stay as places to drop cards; odd values take none.
    expect(within(column("Blocked")).queryByRole("button", { name: "New page in Blocked" })).toBeNull();
    expect(column("Blocked").hasAttribute("data-refuses")).toBe(true);
  });

  it("drags a card to another column, commits the new value, and undoes it", async () => {
    await open();
    await drag(card("Write intro"), column("Done"), () => {
      expect(column("Done").getAttribute("data-over")).toBe("");
      expect(card("Write intro").parentElement!.hasAttribute("data-carried")).toBe(true);
      expect(document.querySelector(".kasten-kanban-ghost")).not.toBeNull();
    });
    // In its new column at once, before the vault has it.
    expect(titlesIn("Done")).toEqual(["Plan budget", "Write intro"]);
    expect(titlesIn("Doing")).toEqual([]);
    expect(column("Done").hasAttribute("data-over")).toBe(false);
    expect(document.querySelector(".kasten-kanban-ghost")).toBeNull();
    await expect.poll(() => text("library/intro.md")).toContain("props:\n  status: Done\n  due: 2026-10-02\n  priority: High\n---\nA first draft");
    expect(await screen.findByText("Moved “Write intro” to Done")).toBeTruthy();
    expect(useWorkspace.getState().notes.find((n) => n.path === "library/intro.md")?.props.status).toBe("Done");

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Undo" })));
    await expect.poll(() => text("library/intro.md")).toContain("  status: Doing\n");
    expect(titlesIn("Doing")).toEqual(["Write intro"]);
    expect(await screen.findByText("Moved “Write intro” back to Doing")).toBeTruthy();
  });

  it("takes a card with a value that is no option back by its commit, and names the value where there is no history", async () => {
    await open();
    await drag(card("Stuck thing"), column("Todo"));
    expect(await screen.findByText("Moved “Stuck thing” to Todo. It was “Blocked”")).toBeTruthy();
    expect(await text("library/stuck.md")).toContain("  status: Todo\n");
    cleanup();

    await open();
    const { runBatch, undoCommit } = fakeBatch(vault);
    await drag(card("Stuck thing"), column("Todo"));
    expect(await screen.findByText("Moved “Stuck thing” to Todo")).toBeTruthy();
    expect(runBatch.mock.calls[0]![0]).toEqual([{ kind: "update_props", path: "library/stuck.md", props: { status: "Todo" } }]);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Undo" })));
    await expect.poll(() => undoCommit.mock.calls.length).toBe(1);
    expect(await screen.findByText("Moved “Stuck thing” back to Blocked")).toBeTruthy();
  });

  it("clears the value when a card goes to “No status”", async () => {
    await open();
    await drag(card("Book flights"), column("No status"));
    expect(titlesIn("No status")).toEqual(["Book flights", "Loose end"]);
    await expect.poll(() => text("library/flights.md")).toBe("---\nid: book-flights\ntitle: Book flights\ntags: [task]\n---\nBook flights.\n");
  });

  it("puts a card back, with the core's reason, when the vault refuses the move", async () => {
    await open();
    vi.spyOn(vault, "updateProps").mockRejectedValue(new Error("Note is locked"));
    await drag(card("Write intro"), column("Todo"));
    expect(titlesIn("Todo")).toContain("Write intro");
    expect(await screen.findByText("Note is locked")).toBeTruthy();
    await waitFor(() => expect(titlesIn("Doing")).toEqual(["Write intro"]));
    expect(titlesIn("Todo")).toEqual(["Book flights"]);
    expect(await text("library/intro.md")).toContain("  status: Doing\n");
  });

  it("does nothing when a card is dropped in its own column or one that cannot take it", async () => {
    await open();
    const write = vi.spyOn(vault, "updateProps");
    await drag(card("Write intro"), column("Doing"), () => expect(column("Doing").getAttribute("data-over")).toBe("home"));
    await drag(card("Write intro"), column("Blocked"), () => expect(column("Blocked").getAttribute("data-over")).toBe("refused"));
    expect(titlesIn("Doing")).toEqual(["Write intro"]);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(write).not.toHaveBeenCalled();
    expect(useWorkspace.getState().toasts).toEqual([]);
  });

  it("puts a carried card back on Escape, without the window seeing the key", async () => {
    await open();
    const write = vi.spyOn(vault, "updateProps");
    const window_ = vi.fn();
    window.addEventListener("keydown", window_);
    fireEvent.pointerDown(card("Write intro"), { button: 0, buttons: 1, pointerId: 2, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(column("Done"), { buttons: 1, pointerId: 2, clientX: 80, clientY: 40 });
    expect(column("Done").getAttribute("data-over")).toBe("");
    fireEvent.keyDown(document.body, { key: "Escape" });
    window.removeEventListener("keydown", window_);
    expect(window_).not.toHaveBeenCalled();
    expect(document.querySelector(".kasten-kanban-ghost")).toBeNull();
    expect(column("Done").hasAttribute("data-over")).toBe(false);
    expect(card("Write intro").parentElement!.hasAttribute("data-carried")).toBe(false);
    // Letting go afterwards changes nothing.
    await act(async () => fireEvent.pointerUp(column("Done"), { button: 0, pointerId: 2, clientX: 80, clientY: 40 }));
    expect(titlesIn("Doing")).toEqual(["Write intro"]);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(write).not.toHaveBeenCalled();
  });

  it("says so when the select has no options and no note has a value", async () => {
    vault = new MemoryVault({ "tags/idea.yaml": "name: idea\nproperties:\n  - {key: stage, type: select}\nviews:\n  - {name: Board, type: kanban}\n" });
    useWorkspace.setState({ place: { view: "tags" }, toasts: [] });
    await useWorkspace.getState().connect({ client: vault });
    await useTags.getState().load();
    render(<TagDatabase tag="idea" />);
    expect(await screen.findByText(/“stage” has no options yet/)).toBeTruthy();
  });

  it("peeks at a card on click, opens it in a tab on a middle click, and leaves a press that did not travel a click", async () => {
    await open();
    const openPath = vi.spyOn(useWorkspace.getState(), "openPath");
    const budget = card("Plan budget");
    fireEvent.pointerDown(budget, { button: 0, buttons: 1, pointerId: 3, clientX: 5, clientY: 5 });
    fireEvent.pointerMove(budget, { buttons: 1, pointerId: 3, clientX: 7, clientY: 6 });
    fireEvent.pointerUp(budget, { button: 0, pointerId: 3, clientX: 7, clientY: 6 });
    fireEvent.click(budget);
    fireEvent(budget, new MouseEvent("auxclick", { bubbles: true, button: 1 }));
    fireEvent.click(budget, { shiftKey: true });
    // A plain click peeks at the card, as in Notion's boards.
    expect(openPath.mock.calls).toEqual([
      ["library/budget.md", "peek"],
      ["library/budget.md", "tab"],
      ["library/budget.md", "stack"],
    ]);
  });

  it("moves the current card with Alt+→ and Alt+←, writing once the keys pause, and opens it with Enter", async () => {
    await open();
    const window_ = vi.fn();
    window.addEventListener("keydown", window_);
    list().focus();
    await press("ArrowDown");
    await press("ArrowRight");
    expect(current()).toBe(card("Book flights"));
    window_.mockClear();
    await press("ArrowRight", { altKey: true });
    // Shown there at once, with the keys still on it; the window's Alt+→ (Forward) never saw it.
    expect(titlesIn("Doing")).toEqual(["Book flights", "Write intro"]);
    expect(columnOf(current())).toBe("Doing");
    await press("ArrowRight", { altKey: true });
    expect(columnOf(current())).toBe("Done");
    expect(document.activeElement).toBe(list());
    expect(window_).not.toHaveBeenCalled();
    window.removeEventListener("keydown", window_);
    await expect.poll(() => text("library/flights.md"), { timeout: KEY_PAUSE + 2000 }).toContain("  status: Done\n");
    // One write for the run: the Undo goes back to where it started.
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: "Undo" })));
    await expect.poll(() => text("library/flights.md")).toContain("  status: Todo\n");
    await waitFor(() => expect(titlesIn("Todo")).toEqual(["Book flights"]));

    const openPath = vi.spyOn(useWorkspace.getState(), "openPath");
    await press("Enter");
    fireEvent.keyUp(list(), { key: "Enter" });
    await press("Enter", { ctrlKey: true });
    expect(openPath.mock.calls).toEqual([
      ["library/flights.md", "peek"],
      ["library/flights.md", "tab"],
    ]);
  });

  it("goes from card to card with the arrow keys, picks with X, opens beside with Space and begins a page with C", async () => {
    await open();
    list().focus();
    await press("ArrowDown");
    expect(current()).toBe(card("Loose end"));
    await press("ArrowRight");
    await press("ArrowRight");
    expect(current()).toBe(card("Write intro"));
    await press("ArrowLeft");
    expect(current()).toBe(card("Book flights"));
    await press("x");
    expect(card("Book flights").getAttribute("aria-selected")).toBe("true");
    const openPath = vi.spyOn(useWorkspace.getState(), "openPath");
    await press(" ");
    expect(openPath).toHaveBeenCalledWith("library/flights.md", "peek-side");
    fireEvent.keyUp(list(), { key: " " });
    await press("c");
    expect(within(column("Todo")).getByRole("textbox", { name: "Title of a new page in Todo" })).toBe(document.activeElement);
  });

  it("adds pages to a column from its foot, one after another, carrying the tag and the column's value", async () => {
    await open();
    await act(async () => fireEvent.click(within(column("Doing")).getByRole("button", { name: "New page in Doing" })));
    const field = within(column("Doing")).getByRole<HTMLInputElement>("textbox", { name: "Title of a new page in Doing" });
    expect(document.activeElement).toBe(field);
    for (const title of ["Draft outline", "Ask for photos"]) {
      fireEvent.change(field, { target: { value: title } });
      await act(async () => fireEvent.keyDown(field, { key: "Enter" }));
      // The field stays for the next one, empty.
      expect(field.value).toBe("");
      await expect.poll(async () => (await vault.list()).find((n) => n.title === title)?.props).toEqual({ status: "Doing" });
    }
    expect((await vault.list()).find((n) => n.title === "Draft outline")?.tags).toEqual(["task"]);
    // Beside the field while it is open, then where the view puts them.
    await waitFor(() => expect(titlesIn("Doing")).toEqual(["Write intro", "Draft outline", "Ask for photos"]));
    await act(async () => fireEvent.keyDown(field, { key: "Escape" }));
    expect(within(column("Doing")).queryByRole("textbox")).toBeNull();
    expect(titlesIn("Doing")).toEqual(["Ask for photos", "Draft outline", "Write intro"]);

    await act(async () => fireEvent.click(within(column("No status")).getByRole("button", { name: "New page in No status" })));
    const loose = within(column("No status")).getByRole("textbox");
    fireEvent.change(loose, { target: { value: "Someday" } });
    await act(async () => fireEvent.keyDown(loose, { key: "Enter" }));
    await waitFor(() => expect(titlesIn("No status")).toContain("Someday"));
    expect((await vault.list()).find((n) => n.title === "Someday")?.props).toEqual({});
  });

  it("colours cards by a select with a thin edge, and keeps the choice in the tag's YAML", async () => {
    await open();
    const edge = (title: string) => card(title).querySelector(".kasten-kanban-edge");
    expect(edge("Write intro")).toBeNull();
    await choose("Colour by", "priority");
    await expect.poll(async () => (await views())[0]).toEqual({ name: "Board", type: "kanban", group_by: "status", color_by: "priority" });
    expect(edge("Write intro")).not.toBeNull();
    expect(edge("Book flights")).toBeNull();
    await choose("Colour by", "None");
    await expect.poll(async () => (await views())[0]).toEqual({ name: "Board", type: "kanban", group_by: "status" });
    expect(edge("Write intro")).toBeNull();
  });

  it("hides empty columns when asked, and shows them again", async () => {
    await open();
    await drag(card("Book flights"), column("Done"));
    await choose("Hide empty columns");
    await expect.poll(async () => (await views())[0]!.hide_empty).toBe(true);
    expect(within(board()).queryByRole("rowgroup", { name: "Todo" })).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Show 1 empty column" })));
    await expect.poll(async () => "hide_empty" in (await views())[0]!).toBe(false);
    expect(column("Todo")).toBeTruthy();
  });

  it("adds a Status with one button and groups by it, leaving the other properties as written, and one Undo takes it back", async () => {
    await open("meeting");
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: "Add a Status" })));
    const file = async () => (vault as unknown as { data: { tags: Record<string, string> } }).data.tags["tags/meeting.yaml"]!;
    await expect.poll(file).toContain("{key: status, type: select, options: [Todo, Doing, Done]}");
    expect(await file()).toContain("hint: When it is");
    expect(await file()).toContain("key: attendees");
    await waitFor(() => expect(within(board()).getAllByRole("rowgroup").map((c) => c.getAttribute("aria-label"))).toEqual(["Todo", "Doing", "Done"]));
    expect((await vault.tagSchemas()).find((s) => s.name === "meeting")!.views).toEqual([{ name: "Board", type: "kanban", group_by: "status" }]);
    // Its own notice: one of the test before can still come in.
    const notice = (await screen.findByText(/^Added a Status/)).closest<HTMLElement>(".kasten-toast")!;
    await act(async () => fireEvent.click(within(notice).getByRole("button", { name: "Undo" })));
    await expect.poll(async () => (await vault.tagSchemas()).find((s) => s.name === "meeting")).toMatchObject({ properties: [{ key: "date" }, { key: "attendees" }], views: [{ name: "Board", type: "kanban" }] });
    expect(await file()).toContain("hint: When it is");
  });
});

describe("cards put in place by hand", () => {
  // Each card is 60 high, one under the other, 100 from the top.
  const tall = (el: HTMLElement) => (el.dataset.flip !== undefined ? 60 : 0);
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return tall(this);
    });
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
      return this.dataset.flip === undefined ? 0 : [...this.parentElement!.querySelectorAll("[data-flip]")].indexOf(this) * 60;
    });
  });
  const more = { "library/pay.md": note("Pay the deposit", "  status: Done\n"), "library/ask.md": note("Ask around", "  status: Done\n") };
  const ids = async () => new Map((await vault.list()).map((n) => [n.id, n.title]));
  /** Carries `from` over a column, its top at `top`. */
  async function carry(from: HTMLElement, over: HTMLElement, top: number) {
    fireEvent.pointerDown(from, { button: 0, buttons: 1, pointerId: 7, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(over, { buttons: 1, pointerId: 7, clientX: 60, clientY: top });
    await act(async () => fireEvent.pointerUp(over, { button: 0, pointerId: 7, clientX: 60, clientY: top }));
  }

  /** A vault with a history, which writes the properties of a batch as well. */
  function history() {
    const { runBatch, undoCommit } = fakeBatch(vault);
    const order = runBatch.getMockImplementation()!;
    runBatch.mockImplementation(async (changes) => {
      for (const change of changes) if (change.kind === "update_props") await vault.updateProps(change.path as string, change.props as Record<string, unknown>);
      return order(changes);
    });
    return { runBatch, undoCommit };
  }

  it("drops a card between two of another column: one commit with its value and the order, and one Undo", async () => {
    await open("task", more);
    const { runBatch, undoCommit } = history();
    expect(titlesIn("Done")).toEqual(["Ask around", "Pay the deposit", "Plan budget"]);
    await carry(card("Write intro"), column("Done"), 70);
    expect(titlesIn("Done")).toEqual(["Ask around", "Write intro", "Pay the deposit", "Plan budget"]);
    await waitFor(() => expect(runBatch).toHaveBeenCalledTimes(1));
    const [props, order] = runBatch.mock.calls[0]![0];
    expect(props).toEqual({ kind: "update_props", path: "library/intro.md", props: { status: "Done" } });
    expect(order).toMatchObject({ kind: "set_view_order", tag: "task", view: "Board" });
    const named = await ids();
    const titles = (order!.ids as string[]).map((id) => named.get(id));
    expect(titles.indexOf("Write intro")).toBe(titles.indexOf("Pay the deposit") - 1);
    expect(titles).toHaveLength(7);
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: "Undo" })));
    await waitFor(() => expect(undoCommit).toHaveBeenCalledTimes(1));
  });

  it("carries every picked card", async () => {
    await open("task", more);
    const { runBatch } = history();
    for (const title of ["Pay the deposit", "Write intro"]) await act(async () => fireEvent.click(card(title).querySelector("[data-pick]")!));
    await carry(card("Write intro"), column("Todo"), 100);
    expect(titlesIn("Todo").sort()).toEqual(["Book flights", "Pay the deposit", "Write intro"]);
    await waitFor(() => expect(runBatch).toHaveBeenCalledTimes(1));
    expect(runBatch.mock.calls[0]![0].map((change) => change.kind)).toEqual(["update_props", "update_props", "set_view_order"]);
  });

  it("puts a card back where the vault refuses", async () => {
    await open("task", more);
    let refuse = () => {};
    const { runBatch } = history();
    runBatch.mockImplementation(() => new Promise((_, no) => (refuse = () => no(new Error("Note is locked")))));
    await carry(card("Write intro"), column("Done"), 70);
    // It lies in its new column before the vault is asked at all.
    expect(titlesIn("Done")).toContain("Write intro");
    expect(runBatch).not.toHaveBeenCalled();
    await waitFor(() => expect(runBatch).toHaveBeenCalledTimes(1));
    await act(async () => refuse());
    expect(await screen.findByText(/Nothing was changed: note is locked/)).toBeTruthy();
    await waitFor(() => expect(titlesIn("Doing")).toEqual(["Write intro"]));
    expect(await text("library/intro.md")).toContain("  status: Doing\n");
  });

  it("moves the current card down with Alt+↓, and keeps the order without a history too", async () => {
    await open("task", more);
    await act(async () => fireEvent.click(card("Ask around")));
    await press("ArrowDown", { altKey: true });
    expect(titlesIn("Done")).toEqual(["Pay the deposit", "Ask around", "Plan budget"]);
    await expect.poll(async () => (await views())[0]!.order, { timeout: KEY_PAUSE + 2000 }).toHaveLength(7);
    expect(titlesIn("Done")).toEqual(["Pay the deposit", "Ask around", "Plan budget"]);
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: "Undo" })));
    await waitFor(() => expect(titlesIn("Done")).toEqual(["Ask around", "Pay the deposit", "Plan budget"]));
  });
});
