// What makes the page of all projects one to rely on: it is there at once,
// nothing moves under the hand, a part that fails leaves the others alone,
// a number is what a press shows, and it comes back as it was left.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TaskRow } from "../../../../lib/vault/types";
import { useTaskRows } from "../../../dashboard/task-rows";
import { useReview } from "../../../review/store";
import { applyRevision, NO_REVISION } from "../../../workspace/revision";
import { useWorkspace } from "../../../workspace/store";
import { filterField, mountHub, rowOf, rowTitles, setup, show, theList } from "../hub-test-kit";
import { NOW, projectNote, summary } from "../test-support";

const line = (folder: string, text: string, due: string | null = null, n = 1) => ({ path: `projects/${folder}/plan.md`, title: "Plan", line: n, text, done: false, due }) as unknown as TaskRow;
const a = summary("alpha");
const b = summary("beta");
const c = summary("cedar");
/** Every project with a to-do: none needs a look. */
const steps = [line("alpha", "Write"), line("beta", "Draw"), line("cedar", "Read")];
const key = (name: string, more: object = {}) => {
  fireEvent.keyDown(document.activeElement ?? document.body, { key: name, ...more });
  fireEvent.keyUp(document.activeElement ?? document.body, { key: name });
};
const start = (list = [a, b, c], tasks = steps, extra = {}) => {
  useTaskRows.setState({ rows: null });
  useReview.setState({ proposals: [] });
  return setup(list, { tasks: vi.fn(async () => tasks), ...extra }, null);
};
const needs = () => screen.queryByRole("region", { name: "Needs a look" });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the page", () => {
  it("shows what it showed last time in its first frame, before the vault answers", async () => {
    const { client } = start();
    await mountHub("Project list");
    await screen.findByText("Write");
    cleanup();
    useTaskRows.setState({ rows: null });
    client.projectSummaries!.mockReturnValue(new Promise(() => {}));
    client.tasks!.mockReturnValue(new Promise(() => {}));
    void mountHub("Project list");
    expect(rowTitles()).toEqual(["Alpha", "Beta", "Cedar"]);
    expect(within(rowOf("Alpha")).getByText("Write")).toBeTruthy();
  });

  it("keeps the rows where they are while the pointer is in them, and sorts when it has left", async () => {
    let list = [a, b, c];
    start([], steps, { projectSummaries: vi.fn(async () => list) });
    useWorkspace.setState({ notes: list.map((s) => projectNote(s.folder, s.title)) });
    await mountHub("Project list");
    await screen.findByText("Write");
    const section = screen.getByRole("region", { name: "All projects" });
    fireEvent.pointerMove(section, { pointerType: "mouse" });
    list = [{ ...a, status: "Paused" }, b, c];
    act(() => applyRevision({ ...NO_REVISION, all: 9, notes: 9 }));
    await waitFor(() => expect(within(rowOf("Alpha")).getByRole("button", { name: /^Paused\./ })).toBeTruthy());
    expect(rowTitles()).toEqual(["Alpha", "Beta", "Cedar"]);
    fireEvent.pointerLeave(section);
    await waitFor(() => expect(rowTitles()).toEqual(["Beta", "Cedar", "Alpha"]));
  });

  it("goes on without the to-dos when they do not come, says so in one line, and tries again", async () => {
    vi.useRealTimers();
    vi.useFakeTimers({ shouldAdvanceTime: true, now: NOW });
    const { client } = start([a, b], steps, { tasks: vi.fn(async () => Promise.reject(new Error("no"))) });
    void mountHub("Project list");
    // The projects first, then the wait for their to-dos.
    await act(async () => vi.advanceTimersByTimeAsync(500));
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(rowTitles()).toEqual(["Alpha", "Beta"]);
    // Nothing is said about steps nobody could read.
    expect(needs()).toBeNull();
    const line = screen.getByRole("alert");
    client.tasks!.mockResolvedValue(steps);
    fireEvent.click(within(line).getByRole("button", { name: "Try again" }));
    await act(async () => vi.advanceTimersByTimeAsync(500));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Write")).toBeTruthy();
  });

  it("comes back as it was left: the filter, and the row the keys were on", async () => {
    start();
    await mountHub("Project list");
    act(() => theList().focus());
    key("ArrowDown");
    key("ArrowDown");
    const on = rowTitles().find((t) => rowOf(t).dataset.current !== undefined);
    expect(on).toBeTruthy();
    cleanup();
    await mountHub("Project list");
    await waitFor(() => expect(rowOf(on!).dataset.current).toBeDefined());
    fireEvent.change(filterField(), { target: { value: "bet" } });
    await waitFor(() => expect(rowTitles()).toEqual(["Beta"]));
    cleanup();
    await mountHub("Project list");
    expect(filterField().value).toBe("bet");
    expect(rowTitles()).toEqual(["Beta"]);
  });
});

describe("Needs a look", () => {
  const many = Array.from({ length: 7 }, (_, i) => summary(`p${i}`, { title: `P${i}` }));

  it("is not there when nothing needs one", async () => {
    start();
    await mountHub("Project list");
    await screen.findByText("Write");
    expect(needs()).toBeNull();
  });

  it("names five at most and counts them all, and the count is what a press lists", async () => {
    start([...many, a], steps);
    await mountHub("Project list");
    const section = await screen.findByRole("region", { name: "Needs a look" });
    expect(section.querySelectorAll(".ui-row")).toHaveLength(5);
    expect(within(section).getByRole("button", { name: /^Needs a look/ }).textContent).toContain("7");
    fireEvent.click(within(section).getByRole("button", { name: "Show all" }));
    expect(rowTitles()).toHaveLength(7);
    show(/^All projects/);
    expect(needs()).toBeTruthy();
    fireEvent.click(within(needs()!).getByRole("button", { name: /^Needs a look/ }));
    expect(needs()!.querySelectorAll(".ui-row")).toHaveLength(0);
  });

  it("names what agents propose, and goes to Review", async () => {
    start();
    await mountHub("Project list");
    await screen.findByText("Write");
    act(() => useReview.setState({ proposals: [{ id: "1", status: "pending", target: { path: "projects/beta/plan.md", title: "Plan" } } as never] }));
    const section = await screen.findByRole("region", { name: "Needs a look" });
    expect(within(section).getByText("A proposal waits")).toBeTruthy();
    fireEvent.click(within(section).getByRole("button", { name: /^Review what is proposed/ }));
    expect(useWorkspace.getState().place.view).toBe("review");
  });

  it("is one run with the list and the filter for the arrows", async () => {
    start([summary("p0", { title: "P0" }), a], [line("alpha", "Write")]);
    await mountHub("Project list");
    await screen.findByRole("grid", { name: "Projects that need a look" });
    // Where the person was last may stand between the two.
    const lists = [...document.querySelectorAll<HTMLElement>("[data-section] [data-list-keys]")];
    expect(lists.at(-1)).toBe(theList());
    act(() => filterField().focus());
    key("ArrowDown");
    // Each of the sections above the list has one row here.
    for (const list of lists) {
      expect(document.activeElement).toBe(list);
      key("ArrowDown");
    }
    // Past the group's name, as far as there is a row.
    expect(document.activeElement).toBe(theList());
    for (const list of [...lists].reverse()) {
      for (let i = 0; i < 3 && list === theList() && document.activeElement === list; i++) key("ArrowUp");
      if (list !== theList()) {
        expect(document.activeElement).toBe(list);
        key("ArrowUp");
      }
    }
    expect(document.activeElement).toBe(filterField());
  });
});

describe("a row", () => {
  it("takes a line on A, and makes a page of it with Ctrl+Enter", async () => {
    const { client } = start();
    await mountHub("Project list");
    await screen.findByText("Write");
    act(() => theList().focus());
    while (rowOf("Alpha").dataset.current === undefined) key("ArrowDown");
    key("a");
    const field = screen.getByRole("textbox", { name: "Add a next step to “Alpha”" });
    fireEvent.change(field, { target: { value: "Methods" } });
    fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
    await waitFor(() => expect(client.create).toHaveBeenCalledWith(expect.objectContaining({ kind: "page", title: "Methods", project: "alpha" })));
    expect(await within(rowOf("Alpha")).findByRole("button", { name: "Undo" })).toBeTruthy();
    expect(document.activeElement).toBe(theList());
  });

  it("lists on O what was worked on last, the person's own place first", async () => {
    start([summary("alpha", { mine: { path: "projects/alpha/mine.md", title: "Mine", kind: "page", modified: NOW - 9 } })]);
    const page = (name: string, modified: number) => ({ ...projectNote("alpha", name, { path: `projects/alpha/${name}.md`, kind: "page" }), modified });
    useWorkspace.setState((s) => ({ notes: [...s.notes, page("One", NOW - 1), page("Two", NOW - 2)] }));
    await mountHub("Project list");
    expect(await within(rowOf("Alpha")).findByRole("button", { name: /^Open Mine/ })).toBeTruthy();
    act(() => theList().focus());
    while (rowOf("Alpha").dataset.current === undefined) key("ArrowDown");
    key("o");
    const menu = screen.getByRole("menu", { name: "Worked on last in Alpha" });
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent!.replace(/just now|.* ago$/, ""))).toEqual(["Mine", "One", "Two"]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: /^One/ }));
    expect(useWorkspace.getState().place.path).toBe("projects/alpha/One.md");
  });
});
