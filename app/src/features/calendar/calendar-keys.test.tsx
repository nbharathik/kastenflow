// The Calendar without a mouse: one stop in the Tab order, the arrows from
// day to day, into a day's things and back, and what repeats.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { addDays, longDay } from "../../lib/dates";
import { usePeek } from "../peek/store";
import { CALENDAR_SHOW, usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { undoLast } from "../workspace/undo";
import { monthsOn } from "./grid-keys";
import { periodTitle } from "./layout";
import { cell, dayCells, openCalendar, TASK_YAML, today } from "./test-kit";

const PAGE = "library/plan.md";
const SEED = {
  "tags/task.yaml": TASK_YAML,
  "library/ship.md": `---\ntitle: Ship\ntags: [task]\nprops:\n  due: ${today}\n  status: Todo\n---\n`,
  [PAGE]: `---\ntitle: Plan\n---\n- [ ] Call the printer @${today}\n- [ ] Stretch every day @${today}\n`,
};

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("kasten.calendar.plan", "0");
  usePeek.setState({ peek: null });
  useWorkspace.setState({ client: null, ready: false, notes: [], ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  usePrefs.setState({ calendarShow: CALENDAR_SHOW, singleKeys: true, weekStart: 1 });
});
afterEach(() => {
  cleanup();
  usePrefs.setState({ singleKeys: true });
});

const press = (key: string, more: object = {}) => act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key, ...more }));
const focused = () => document.activeElement as HTMLElement;
const onDay = () => focused().getAttribute("role") === "gridcell" && focused().dataset.day;
const heading = () => screen.getByRole("heading", { level: 1 }).textContent;

async function open() {
  const vault = await openCalendar(SEED);
  await within(cell(today)).findByRole("button", { name: "Call the printer" });
  act(() => focused().blur());
  return vault;
}

describe("the Calendar by keys", () => {
  it("is one stop in the Tab order, named by its date and what is on it", async () => {
    await open();
    const stops = [...document.querySelectorAll<HTMLElement>(".kasten-cal *")].filter((el) => el.tabIndex >= 0);
    expect(stops).toEqual([cell(today)]);
    expect(cell(today).getAttribute("aria-label")).toBe(`${longDay(today)}, today, 3 to-dos`);
    const grid = screen.getByRole("grid", { name: "Month" });
    expect(within(grid).getAllByRole("columnheader")).toHaveLength(7);
  });

  it("goes by day and week, turning the page only where the day is in another month", async () => {
    await open();
    await press("ArrowRight");
    expect(onDay()).toBe(addDays(today, 1));
    await press("ArrowDown");
    expect(onDay()).toBe(addDays(today, 8));
    expect(heading()).toBe(periodTitle(addDays(today, 8), "month"));
    await press("Home");
    expect(new Date(`${onDay()}T12:00`).getDay()).toBe(1);
    await press("End");
    expect(new Date(`${onDay()}T12:00`).getDay()).toBe(0);
    await press("t");
    expect(onDay()).toBe(today);
    await press("PageDown");
    expect(onDay()).toBe(monthsOn(today, 1));
    expect(heading()).toBe(periodTitle(monthsOn(today, 1), "month"));
    // The month that is left takes its stop with it.
    expect(dayCells().filter((day) => day.tabIndex === 0)).toEqual([focused()]);
  });

  it("goes into a day by Enter, through what is on it, and back by Esc", async () => {
    await open();
    await press("t");
    await press("Enter");
    const dialog = screen.getByRole("dialog", { name: `Everything on ${longDay(today)}` });
    expect(dialog.contains(focused())).toBe(true);
    expect(focused().dataset.chip).toBeTruthy();
    const first = focused();
    await press("ArrowDown");
    expect(focused()).not.toBe(first);
    expect(focused().dataset.chip).toBeTruthy();
    await press("Escape");
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(onDay()).toBe(today));

    // In the week everything is there already.
    await press("w");
    expect(onDay()).toBe(today);
    await press("Enter");
    expect(focused().dataset.chip).toBe("library/ship.md#due");
    await press("Escape");
    expect(onDay()).toBe(today);
  });

  it("adds to the day the keys are on with C", async () => {
    await open();
    await press("ArrowRight");
    await press("c");
    const day = addDays(today, 1);
    expect(focused()).toBe(within(cell(day)).getByRole("textbox", { name: `New to-do on ${longDay(day)}` }));
    await press("Escape");
    expect(onDay()).toBe(day);
  });

  it("has no letters where single keys are off", async () => {
    await open();
    usePrefs.setState({ singleKeys: false });
    await press("w");
    await press("c");
    expect(heading()).toBe(periodTitle(today, "month"));
    expect(screen.queryByRole("textbox", { name: /^New/ })).toBeNull();
    await press("ArrowRight");
    expect(onDay()).toBe(addDays(today, 1));
  });

  it("moves a to-do with Alt+→, takes its day with Backspace, and ticks it with Space", async () => {
    const vault = await open();
    const text = async () => (await vault.read(PAGE)).text;
    const tomorrow = addDays(today, 1);
    act(() => within(cell(today)).getByRole("button", { name: "Call the printer" }).focus());
    await press("ArrowRight", { altKey: true });
    await waitFor(() => expect(focused().closest("[data-day]")?.getAttribute("data-day")).toBe(tomorrow));
    expect(focused().getAttribute("aria-label")).toBe("Call the printer");
    await waitFor(async () => expect(await text()).toContain(`Call the printer @${tomorrow}\n`));
    await press("Backspace");
    await waitFor(async () => expect(await text()).toContain("- [ ] Call the printer\n"));
    // Gone from the day, the focus is on the day it was on.
    expect(onDay()).toBe(tomorrow);
    await act(async () => void (await undoLast()));
    await waitFor(async () => expect(await text()).toContain(`Call the printer @${tomorrow}\n`));
    const chip = await within(cell(tomorrow)).findByRole("button", { name: "Call the printer" });
    act(() => chip.focus());
    await press(" ");
    await waitFor(async () => expect(await text()).toContain(`- [x] Call the printer @${tomorrow}\n`));
  });
});

describe("a to-do that repeats", () => {
  it("shows its next times faintly, to be opened and not ticked or dragged", async () => {
    const vault = await open();
    const tomorrow = addDays(today, 1);
    await press("w");
    // The week after always holds seven of them.
    await press("PageDown");
    const day = addDays(today, 7);
    const ghost = within(cell(day)).getByRole("button", { name: "Stretch every day, comes back this day" }).closest<HTMLElement>(".kasten-cal-chip")!;
    expect(ghost.className).toContain("is-ghost");
    expect(ghost.getAttribute("draggable")).toBe("false");
    expect(within(ghost).queryByRole("button", { name: /Tick/ })).toBeNull();
    expect(cell(day).getAttribute("aria-label")).toBe(`${longDay(day)}, 1 repeat`);
    // Ticking the real one brings the next.
    await press("t");
    const real = within(cell(today)).getByRole("button", { name: /^Stretch/ }).closest<HTMLElement>("[data-task]")!;
    await act(async () => fireEvent.click(within(real).getByRole("button", { name: /Tick it/ })));
    await waitFor(async () => expect((await vault.read(PAGE)).text).toContain(`- [ ] Stretch every day @${tomorrow}\n`));
  });
});
