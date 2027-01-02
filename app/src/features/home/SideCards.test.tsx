// The slim column beside Home's list: the first open to-dos and the Inbox.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dayFrom } from "../../lib/dates";
import type { NoteFile, NoteMeta, TaskRow, VaultClient } from "../../lib/vault/types";
import { useTaskRows } from "../dashboard/task-rows";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { Inbox, Todos } from "./SideCards";

const today = dayFrom(0);

let line = 0;
const todo = (text: string, over: Partial<TaskRow> = {}): TaskRow => ({ path: "library/plans.md", title: "Plans", icon: null, line: line++, done: false, text, due: null, at: null, ...over });

const card = (title: string, minutes: number): NoteMeta => ({
  path: `inbox/${title.toLowerCase().replace(/\W+/g, "-")}.md`,
  id: null,
  title,
  kind: "card",
  icon: null,
  cover: null,
  parent: null,
  project: null,
  tags: [],
  modified: Date.now() - minutes * 60_000,
  created: null,
  updated: null,
  excerpt: "",
  words: 0,
  props: {},
  locked: false,
});

const go = vi.fn();
beforeEach(() => {
  go.mockClear();
  useWorkspace.setState({ client: null, notes: [], ...derive(initialLayout()), go });
  useTaskRows.setState({ rows: [] });
});
afterEach(cleanup);

describe("Home's To-dos", () => {
  it("shows the first five open ones, overdue first, and says how many more", () => {
    useTaskRows.setState({
      rows: [
        todo("Later", { due: dayFrom(5) }),
        todo("Someday"),
        todo("Overdue", { due: dayFrom(-3) }),
        todo("Soon", { due: dayFrom(1) }),
        todo("Done already", { done: true }),
        todo("Today", { due: today }),
        todo("Another"),
        todo("In a template", { path: "templates/journal.md" }),
      ],
    });
    render(<Todos />);
    const card = screen.getByRole("region", { name: "To-dos" });
    expect(within(card).getAllByRole("checkbox").map((c) => c.getAttribute("aria-label"))).toEqual(["Overdue", "Today", "Soon", "Later", "Someday"]);
    fireEvent.click(within(card).getByRole("button", { name: "1 more" }));
    expect(go).toHaveBeenCalledWith({ view: "tasks" });
    expect(within(card).queryByRole("button", { name: /Show \d+ done/ })).toBeNull();
    expect(within(card).queryByRole("button", { name: /Show all/ })).toBeNull();
  });

  it("leaves out what is due today when Today lists it", () => {
    useTaskRows.setState({ rows: [todo("Due today", { due: today }), todo("Due tomorrow", { due: dayFrom(1) }), todo("No day")] });
    render(<Todos withToday />);
    expect(within(screen.getByRole("region", { name: "To-dos" })).getAllByRole("checkbox").map((c) => c.getAttribute("aria-label"))).toEqual(["Due tomorrow", "No day"]);
  });

  it("moves on at midnight: what was due tomorrow is due today, and Today's list takes it", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      useTaskRows.setState({ rows: [todo("Tomorrow's", { due: dayFrom(1) }), todo("No day")] });
      render(<Todos withToday />);
      const card = screen.getByRole("region", { name: "To-dos" });
      expect(within(card).getAllByRole("checkbox")).toHaveLength(2);
      vi.setSystemTime(new Date(Date.now() + 24 * 3_600_000));
      act(() => void window.dispatchEvent(new Event("focus")));
      expect(within(card).getAllByRole("checkbox").map((c) => c.getAttribute("aria-label"))).toEqual(["No day"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("moves between the to-dos with the arrow keys", () => {
    useTaskRows.setState({ rows: [todo("One"), todo("Two"), todo("Three")] });
    render(<Todos />);
    const boxes = within(screen.getByRole("region", { name: "To-dos" })).getAllByRole("checkbox");
    boxes[0]!.focus();
    fireEvent.keyDown(boxes[0]!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(boxes[1]);
    fireEvent.keyDown(boxes[1]!, { key: "ArrowUp" });
    fireEvent.keyDown(boxes[0]!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(boxes[0]);
  });

  it("has a field to add one, and goes to Tasks from its link", () => {
    render(<Todos />);
    const card = screen.getByRole("region", { name: "To-dos" });
    expect(within(card).getByRole("textbox", { name: "Add a to-do" })).toBeTruthy();
    expect(card.textContent).toContain("Nothing to do.");
    fireEvent.click(within(card).getByRole("button", { name: "Tasks" }));
    expect(go).toHaveBeenCalledWith({ view: "tasks" });
  });

  it("says so when a new to-do is past the end of the list, and not when it is in sight", async () => {
    const page: NoteFile = { meta: card("2026-01-01", 0), text: "", hash: "h" };
    let rows = [1, 2, 3, 4, 5].map((n) => todo(`Day ${n}`, { due: dayFrom(n) }));
    const write = vi.fn(async (_path: string, markdown: string) => {
      rows = [...rows, todo(markdown.replace(/^[^]*- \[ \] /, ""), { path: page.meta.path })];
      return page;
    });
    useWorkspace.setState({ client: { tasks: async () => rows, read: async () => page, append: write } as unknown as VaultClient, ensureJournal: async () => page.meta.path, toasts: [] });
    useTaskRows.setState({ rows });
    render(<Todos />);
    const field = screen.getByRole("textbox", { name: "Add a to-do" });
    const add = async (words: string) => {
      fireEvent.change(field, { target: { value: words } });
      fireEvent.submit(field.closest("form")!);
      await waitFor(() => expect((field as HTMLInputElement).value).toBe(""));
    };
    await add("Water the plants");
    await waitFor(() => expect(useWorkspace.getState().toasts.map((t) => t.text)).toEqual(["Added “Water the plants”"]));
    rows = [];
    await add("Call Ana");
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Call Ana" })).toBeTruthy());
    expect(useWorkspace.getState().toasts).toHaveLength(1);
  });

  it("holds the places of three lines while the to-dos are read", () => {
    useTaskRows.setState({ rows: null });
    render(<Todos />);
    const card = screen.getByRole("region", { name: "To-dos" });
    expect(card.querySelectorAll(".kasten-todo-bone")).toHaveLength(3);
    expect(card.textContent).not.toContain("Nothing to do.");
  });

  it("gives the words their room first: the day in few words beside them, the project under them, and all of them on a long one", () => {
    const long = "Draft the evaluation section of the duplicate score for photos report ".repeat(3).trim();
    useTaskRows.setState({ rows: [todo(long, { due: dayFrom(-1), at: "14:30" })] });
    render(<Todos />);
    const words = screen.getByRole("button", { name: long });
    expect(words.title).toBe(long);
    const row = words.closest(".kasten-todo")!;
    expect(row.querySelector(".kasten-todo-place")!.textContent).toBe("Plans");
    expect(row.querySelector(".kasten-todo-due")!.textContent).toBe("Yesterday 14:30");
  });

  it("opens the page at a to-do by a press on its words", () => {
    const openPath = vi.fn();
    useWorkspace.setState({ openPath });
    useTaskRows.setState({ rows: [todo("Order gravel")] });
    render(<Todos />);
    fireEvent.click(screen.getByRole("button", { name: "Order gravel" }));
    expect(openPath.mock.calls[0]![0]).toBe("library/plans.md");
  });
});

describe("Home's Inbox", () => {
  it("shows a count and the first three, newest first, with a link to triage the rest", () => {
    useWorkspace.setState({ notes: [card("Oldest", 90), card("Newest", 0), card("Second", 5), card("Third", 10)] });
    render(<Inbox />);
    const region = screen.getByRole("region", { name: "Inbox" });
    expect(within(region).getByText("4")).toBeTruthy();
    const rows = within(region).getAllByRole("button").filter((b) => b.className.includes("kasten-dash-row"));
    expect(rows.map((r) => r.querySelector(".kasten-dash-row-title")?.textContent)).toEqual(["Newest", "Second", "Third"]);
    expect(rows[0]!.querySelector(".kasten-dash-row-detail")?.textContent).toBe("now");
    expect(rows[1]!.querySelector(".kasten-dash-row-detail")?.textContent).toBe("5m");
    // Triage opens the Inbox in triage mode.
    fireEvent.click(within(region).getByRole("button", { name: "Sort" }));
    expect(go).toHaveBeenCalledWith({ view: "inbox", path: "triage" });
  });

  it("counts captures nobody has filed with the Inbox, and leaves out what is put off or filed", () => {
    const capture = (title: string, over: Partial<NoteMeta>): NoteMeta => ({ ...card(title, 3), path: `library/${title.toLowerCase()}.md`, tags: ["capture"], ...over });
    useWorkspace.setState({
      notes: [
        card("In the inbox", 1),
        capture("Saved", {}),
        capture("Filed", { props: { status: "Filed" } }),
        capture("Elsewhere", { project: "trip" }),
        { ...card("Later", 2), props: { review_after: dayFrom(5) } },
      ],
    });
    render(<Inbox />);
    const region = screen.getByRole("region", { name: "Inbox" });
    expect(within(region).getByText("2")).toBeTruthy();
    expect(within(region).getByText("Saved")).toBeTruthy();
    for (const left of ["Filed", "Elsewhere", "Later"]) expect(within(region).queryByText(left)).toBeNull();
  });

  it("is not there while the Inbox is empty", () => {
    render(<Inbox />);
    expect(screen.queryByRole("region", { name: "Inbox" })).toBeNull();
  });
});
