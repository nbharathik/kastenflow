// The parts that show the vault and rows, drawn in a widget: what they say,
// their keys, and that an edit writes only its own cell.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dayFrom } from "../../../../lib/dates";
import { REST_MS } from "../../../../lib/motion";
import type { NoteMeta, TaskRow, VaultClient } from "../../../../lib/vault/types";
import { useTaskRows } from "../../../dashboard/task-rows";
import * as actions from "../../../dashboard/todo-actions";
import { useWorkspace } from "../../../workspace/store";
import { change } from "../../model/change";
import type { WidgetHost } from "../host";
import { WidgetView } from "../WidgetView";

const note = (path: string, title: string, more: Partial<NoteMeta> = {}): NoteMeta => ({
  path, id: path, title, kind: "page", icon: null, cover: null, parent: null, project: null, tags: [], modified: Date.now(), created: null, updated: null, excerpt: "", words: 0, props: {}, locked: false, ...more,
});
const task = (text: string, due: string | null, path = "library/a.md"): TaskRow => ({ path, title: "Alpha", icon: null, line: text.length, done: false, text, due });

let text = "";
function Shown({ source, body = "" }: { source: string; body?: string }) {
  const [now, setNow] = useState(source);
  text = now;
  const [host] = useState<WidgetHost>(() => ({
    place: "page", editable: true, pagePath: "library/a.md", pageBody: () => body, source: () => text,
    change: (path, changes) => setNow((text = change(text, path, changes))),
    replace: (next) => setNow((text = next)),
  }));
  return <WidgetView source={now} host={host} />;
}
const show = (source: string, body?: string) => render(<Shown source={source} body={body} />);

const tasks = vi.fn(async (): Promise<TaskRow[]> => []);
beforeEach(() => {
  tasks.mockClear();
  const notes = [note("library/a.md", "Alpha", { props: { cost: 12 } }), note("library/b.md", "Beta", { props: { cost: 30 }, tags: ["book"] })];
  useWorkspace.setState({ client: { tasks } as unknown as VaultClient, notes });
  useTaskRows.setState({ rows: [task("Call", dayFrom(0)), task("Write", dayFrom(1), "library/b.md"), task("Someday", null)] });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("a list", () => {
  it("is one stop for Tab; the arrows move, Space ticks, Enter opens", () => {
    const tick = vi.spyOn(actions, "tickTask").mockResolvedValue();
    const openPath = vi.fn();
    useWorkspace.setState({ openPath });
    show("list: Mine\nshow: tasks");
    const rows = within(screen.getByRole("list", { name: "Mine" })).getAllByRole("button");
    expect(rows.map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    act(() => rows[0]!.focus());
    fireEvent.keyDown(rows[0]!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows[1]);
    fireEvent.keyDown(rows[1]!, { key: " " });
    expect(tick).toHaveBeenCalledWith(expect.objectContaining({ text: "Write" }));
    fireEvent.click(rows[1]!, { ctrlKey: true });
    expect(openPath).toHaveBeenCalledWith("library/b.md", "tab");
  });

  it("says what is not there, and how much more there is", () => {
    show("list\nwhen: overdue");
    expect(screen.getByText("Nothing overdue")).toBeTruthy();
    cleanup();
    show("list: One\nlimit: 1");
    expect(screen.getByRole("button", { name: "2 more" })).toBeTruthy();
  });

  it("of pages asks for no to-dos, and follows the notes", async () => {
    show("list: Books\nshow: pages\ntag: book");
    expect(screen.getByRole("button", { name: /Beta/ })).toBeTruthy();
    act(() => useWorkspace.setState((s) => ({ notes: [...s.notes, note("library/c.md", "Gamma", { tags: ["Book/new"] })] })));
    expect(screen.getByRole("button", { name: /Gamma/ })).toBeTruthy();
    await new Promise((done) => setTimeout(done, 150));
    expect(tasks).not.toHaveBeenCalled();
  });
});

describe("a number", () => {
  it("counts, adds up, and can be used in a sum", () => {
    show("box\n- number: Costs\n  show: pages\n  take: sum\n  property: Cost\n- sum: Half\n  formula: costs / 2");
    expect(screen.getByText("42")).toBeTruthy();
    expect(screen.getByText("21")).toBeTruthy();
  });

  it("says what is missing", () => {
    show("number: Costs\nshow: pages\ntake: average");
    expect(screen.getByText("Say which property to take the average of")).toBeTruthy();
  });
});

describe("a chart", () => {
  const values = () => within(screen.getByRole("table", { hidden: true })).getAllByRole("row", { hidden: true }).map((r) => r.textContent);

  it("draws its rows, a table of the page, and a table of the widget", () => {
    show("chart: Hours\ncolumns: Month | Hours\nrow: Oct | 12\nrow: Nov | 1,250");
    expect(values()).toEqual(["NameHours", "Oct12", "Nov1,250"]);
    cleanup();
    show("chart: Hours\ntable: Spent", "## Spent\n\n| What | How much |\n| --- | --- |\n| Bus | 3 |\n");
    expect(values()).toEqual(["NameHow much", "Bus3"]);
    cleanup();
    show("box\n- table: Costs\n  columns: Item | Price\n  row: Bus | 3\n  calc: Twice = price * 2\n- chart: Drawn\n  table: costs");
    expect(screen.getByRole("table", { name: "Drawn", hidden: true }).textContent).toContain("Twice");
  });

  it("has its values read with the arrow keys", () => {
    show("chart: Hours\ncolumns: Month | Hours\nrow: Oct | 12\nrow: Nov | 18\nunit: h");
    const plot = screen.getByRole("group", { name: /^Hours, 2 values/ });
    fireEvent.keyDown(plot, { key: "ArrowRight" });
    fireEvent.keyDown(plot, { key: "ArrowRight" });
    expect(document.querySelector(".kasten-w-chart-said")!.textContent).toMatch(/^Nov18.h$/);
  });

  it("reads the value the pointer rests on and follows it from there, and a pressed one at once; passing by reads none", () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 600, 200));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      show("chart: Hours\ncolumns: Month | Hours\nrow: Oct | 12\nrow: Nov | 18");
      const said = () => /^(Oct|Nov)?/.exec(document.querySelector(".kasten-w-chart-said")!.textContent!)![0];
      const plot = screen.getByRole("group", { name: /^Hours, 2 values/ });
      const drawn = plot.querySelector("svg")!;
      const to = (x: number, type: "pointerMove" | "pointerDown" = "pointerMove") => fireEvent[type](drawn, { clientX: x, clientY: 60 });
      to(560);
      expect(said()).toBe("");
      act(() => void vi.advanceTimersByTime(REST_MS));
      expect(said()).toBe("Nov");
      to(60);
      expect(said()).toBe("Oct");
      fireEvent.pointerLeave(plot);
      to(560);
      fireEvent.pointerLeave(plot);
      act(() => void vi.advanceTimersByTime(REST_MS));
      expect(said()).toBe("");
      to(560, "pointerDown");
      expect(said()).toBe("Nov");
    } finally {
      vi.useRealTimers();
    }
  });

  it("groups a question by day, with nothing on the other days", () => {
    show("chart: Week\nshow: tasks\nwhen: next 7 days\nby: day");
    expect(values()).toHaveLength(9);
  });

  it("says in one line what is missing", () => {
    for (const [source, line] of [
      ["chart", "Nothing to draw yet: it has no rows"],
      ["chart\ntable: Gone", "There is no table under “Gone”"],
      ["chart\ncolumns: A | B\nrow: a | b", "Nothing to draw: no column after the first has numbers"],
      ["chart\nshow: pages\ntag: none\nby: week", "No pages with #none"],
    ]) {
      show(source!);
      expect(screen.getByText(line!)).toBeTruthy();
      cleanup();
    }
  });
});

describe("a table", () => {
  const TABLE = "table: Costs\n# kept\ncolumns: Item | Price\nrow:   Train|120  \nrow: Hotel \\| bar | 95.5\nedit: yes\ncalc: Twice = price * 2\ntotal: | sum\nother: kept too";
  const cell = (name: string) => screen.getByRole("gridcell", { name });

  it("writes only the row whose cell was changed", () => {
    show(TABLE);
    expect(screen.getByText("215.5")).toBeTruthy();
    fireEvent.click(cell("95.5"));
    const field = screen.getByRole("textbox");
    fireEvent.change(field, { target: { value: "99" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(text).toBe(TABLE.replace("95.5", "99"));
    expect(cell("198")).toBeTruthy();
  });

  it("gives up with Esc, goes on with Tab, and a typed bar stays in its cell", () => {
    show(TABLE);
    fireEvent.keyDown(cell("Train"), { key: "x" });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
    expect(text).toBe(TABLE);
    fireEvent.keyDown(cell("Train"), { key: "Enter" });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "a | b" } });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Tab" });
    expect(text).toContain("row:   a \\| b | 120");
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("120");
  });

  it("adds a row once something is typed, and takes a deleted one back", () => {
    const toast = vi.fn();
    useWorkspace.setState({ toast });
    show(TABLE);
    fireEvent.click(screen.getByRole("button", { name: "New row" }));
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    expect(text).toBe(TABLE);
    fireEvent.click(screen.getByRole("button", { name: "New row" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Bus" } });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Tab" });
    expect(text).toContain("row: Hotel \\| bar | 95.5\nrow: Bus |\n");
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
    fireEvent.keyDown(cell("Train"), { key: "Delete" });
    expect(text).not.toContain("Train");
    act(() => void toast.mock.calls[0]![1].run());
    expect(text.indexOf("Train")).toBeLessThan(text.indexOf("Hotel"));
  });

  it("goes on to another new row with Enter, until an empty one", () => {
    show(TABLE);
    fireEvent.click(screen.getByRole("button", { name: "New row" }));
    const field = () => screen.getByRole("textbox") as HTMLInputElement;
    fireEvent.change(field(), { target: { value: "Bus" } });
    fireEvent.keyDown(field(), { key: "Tab" });
    fireEvent.change(field(), { target: { value: "7" } });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(field().value).toBe("");
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(text.match(/^row:/gm)).toHaveLength(3);
  });

  it("sorts for the look alone", () => {
    show(TABLE);
    fireEvent.click(screen.getByRole("button", { name: "Price" }));
    expect(screen.getAllByRole("row")[1]!.textContent).toContain("Hotel");
    expect(text).toBe(TABLE);
  });

  it("shows what a question finds, and the first hundred of many rows", () => {
    show("table\nshow: pages\ncolumns: Title | Cost\nsort: cost\norder: down");
    expect(screen.getAllByRole("row").slice(1).map((r) => r.textContent)).toEqual(["Beta30", "Alpha12"]);
    cleanup();
    show(`table\ncolumns: N\n${Array.from({ length: 120 }, (_, i) => `row: n${i}`).join("\n")}`);
    expect(screen.getAllByRole("row")).toHaveLength(101);
    fireEvent.click(screen.getByRole("button", { name: "Show all 120" }));
    expect(screen.getAllByRole("row")).toHaveLength(121);
  });
});
