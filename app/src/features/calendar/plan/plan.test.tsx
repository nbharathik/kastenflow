// Planning a week: to-dos without a day beside it, put on a day or an hour
// by dragging or by keys, and dragged back.

import { act, cleanup, createEvent, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { addDays, dateOf, dayFrom, isoDay, startOfWeek } from "../../../lib/dates";
import { fetchPutOff } from "../../../lib/later";
import { undoLast } from "../../workspace/undo";
import { HOUR_PX } from "../external/hours";
import { cell, openCalendar, TASK_YAML, transfer } from "../test-kit";

const today = dayFrom(0);
const monday = isoDay(startOfWeek(dateOf(today), 1));
const PAGE = "projects/trip/plan.md";
const SEED = {
  "tags/task.yaml": TASK_YAML,
  "projects/trip/_project.md": "---\ntitle: Trip\n---\n",
  [PAGE]: `# Plan\n\n- [ ] Book the train\n- [ ] Call Ana @${today} 09:30\n- [x] Old thing\n`,
  "library/visa.md": "---\ntitle: Get the visa\ntags: [task]\nstatus: Todo\n---\n",
};

beforeAll(fetchPutOff);
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const list = () => screen.getByRole("region", { name: "Without a day" });
const row = (name: string) => within(list()).getByText(name).closest<HTMLElement>("[data-row]")!;
/** jsdom's drag events have no place of their own. */
function over(kind: "dragOver" | "drop", el: HTMLElement, dataTransfer: unknown, clientY: number) {
  const event = createEvent[kind](el, { dataTransfer });
  Object.defineProperty(event, "clientY", { value: clientY });
  fireEvent(el, event);
}
const hours = (day: string) => document.querySelector<HTMLElement>(`.kasten-cal-hours-col[data-day="${day}"]`)!;

async function open(at: "hours" | "days") {
  localStorage.setItem("kasten.calendar.hours", at === "hours" ? "1" : "0");
  const vault = await openCalendar(SEED);
  fireEvent.click(screen.getByRole("button", { name: "Week" }));
  await screen.findByText("Book the train");
  return vault;
}

describe("planning a week", () => {
  it("lists what has no day, by project", async () => {
    await open("days");
    expect(within(list()).getAllByRole("rowgroup").map((group) => group.getAttribute("aria-label"))).toEqual(["Trip", "Other pages"]);
    expect(within(list()).queryByText("Call Ana")).toBeNull();
    expect(within(list()).queryByText("Old thing")).toBeNull();
  });

  it("makes way for the days in a narrow calendar, until it is asked for there", async () => {
    const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(400);
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    try {
      await open("days");
      // Hidden by its styles alone, so nothing is drawn anew as the pane widens again.
      expect(list().hasAttribute("data-asked")).toBe(false);
      fireEvent.keyDown(window, { key: "p" });
      expect(list().hasAttribute("data-asked")).toBe(true);
      fireEvent.click(within(list()).getByRole("button", { name: "Hide the list" }));
      expect(list().hasAttribute("data-asked")).toBe(false);
      // What the person left for a calendar with room is as it was.
      expect(localStorage.getItem("kasten.calendar.plan")).toBeNull();
    } finally {
      width.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("writes the day a to-do is dropped on into its line, and one Undo takes it back", async () => {
    const vault = await open("days");
    const dataTransfer = transfer();
    fireEvent.dragStart(row("Book the train"), { dataTransfer });
    fireEvent.dragOver(cell(today), { dataTransfer });
    fireEvent.drop(cell(today), { dataTransfer });
    await waitFor(async () => expect((await vault.read(PAGE)).text).toContain(`- [ ] Book the train @${today}\n`));
    expect(within(list()).queryByText("Book the train")).toBeNull();
    await act(async () => void (await undoLast()));
    await waitFor(async () => expect((await vault.read(PAGE)).text).toBe(SEED[PAGE]));
  });

  it("gives it the hour it is dropped on", async () => {
    const vault = await open("hours");
    const dataTransfer = transfer();
    fireEvent.dragStart(row("Book the train"), { dataTransfer });
    over("dragOver", hours(today), dataTransfer, 14 * HOUR_PX + 2);
    expect(hours(today).querySelector(".kasten-cal-slot")?.textContent).toBe("14:00");
    over("drop", hours(today), dataTransfer, 14 * HOUR_PX + 2);
    await waitFor(async () => expect((await vault.read(PAGE)).text).toContain(`Book the train @${today} 14:00\n`));
  });

  it("sets the due day of a page that is a task", async () => {
    const vault = await open("days");
    const dataTransfer = transfer();
    fireEvent.dragStart(row("Get the visa"), { dataTransfer });
    fireEvent.drop(cell(today), { dataTransfer });
    await waitFor(async () => expect((await vault.read("library/visa.md")).meta.props.due).toBe(today));
  });

  it("puts it on a day of the week by its number", async () => {
    const vault = await open("days");
    const grid = within(list()).getByRole("grid");
    fireEvent.click(row("Book the train"), { ctrlKey: false });
    act(() => grid.focus());
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    fireEvent.keyDown(grid, { key: "3" });
    await waitFor(async () => {
      const texts = [(await vault.read(PAGE)).text, (await vault.read("library/visa.md")).text].join("\n");
      expect(texts).toContain(addDays(monday, 2));
    });
  });
});
