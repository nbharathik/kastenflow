// A tag database's calendar shows the notes its view shows, in a month or a
// week of its own, whatever the main calendar was last left on.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { useTags } from "../tags/store";
import { TagDatabase } from "../tags/TagDatabase";
import { addDays, monthTitle } from "./dates";
import { cell, shownGrid, today } from "./test-kit";

const TASK = [
  "name: task",
  "properties:",
  "  - {key: status, type: select, options: [Todo, Done]}",
  "  - {key: due, type: date}",
  "views:",
  "  - {name: Open, type: calendar, date: due, filter: [{key: status, op: is_not, value: Done}]}",
  "",
].join("\n");

const task = (title: string, status: string, due: string) => `---\ntitle: ${title}\ntags: [task]\nprops:\n  status: ${status}\n  due: ${due}\n---\n`;

async function open(savedMode: string, seed?: Record<string, string>) {
  localStorage.clear();
  localStorage.setItem("kasten.calendar", savedMode);
  const vault = new MemoryVault(
    seed ?? {
      "tags/task.yaml": TASK,
      "library/ship.md": task("Ship", "Todo", today),
      "library/filed.md": task("Filed", "Done", today),
    },
  );
  useTags.setState({ schemas: null });
  useWorkspace.setState({ place: { view: "tags", path: "#task" }, toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  render(<TagDatabase tag="task" />);
  if (seed && !seed["tags/task.yaml"]!.includes("type: date")) return vault;
  await waitFor(() => expect(document.querySelector('.kasten-cal[aria-busy="false"]')).toBeTruthy(), { timeout: 8000 });
  await act(async () => {});
  return vault;
}

afterEach(cleanup);

describe("a tag database's calendar", () => {
  it("shows only the notes its view's filters let through", async () => {
    await open("month");
    await waitFor(() => expect(within(cell(today)).getByRole("button", { name: "Ship" })).toBeTruthy());
    expect(within(cell(today)).queryByRole("button", { name: "Filed" })).toBeNull();
  });

  it("shows a month when the main calendar was left on its agenda", async () => {
    await open("agenda");
    await waitFor(() => expect(within(cell(today)).getByRole("button", { name: "Ship" })).toBeTruthy());
    expect(screen.getByRole("button", { name: "Month" }).getAttribute("aria-pressed")).toBe("true");
    // The whole six-week grid, into next month, not this month's days alone.
    const grid = shownGrid();
    expect(cell(grid.at(-1)!.at(-1)!)).toBeTruthy();
    expect(cell(grid[0]![0]!)).toBeTruthy();
  });

  it("opens where its pages are, leads back there, and counts those without a day", async () => {
    const there = addDays(today, -200);
    const month = (day: string) => monthTitle(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1);
    await open("month", { "tags/task.yaml": TASK, "library/trip.md": task("Trip", "Todo", there), "library/loose.md": "---\ntitle: Loose\ntags: [task]\n---\n" });
    await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: month(there) })).toBeTruthy());
    expect(within(cell(there)).getByRole("button", { name: "Trip" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pages without a date" }).textContent).toBe("1 without a date");
    // Today is the person's choice from then on, and a line leads back.
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Today" })));
    expect(screen.getByRole("heading", { level: 1, name: month(today) })).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: `Last: ${month(there)}` })));
    expect(screen.getByRole("heading", { level: 1, name: month(there) })).toBeTruthy();
  });

  it("adds a date with one button where there is none", async () => {
    const vault = await open("month", { "tags/task.yaml": "name: task\nproperties:\n  - {key: size, type: text}\nviews:\n  - {name: Days, type: calendar}\n" });
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: "Add a date" })));
    await waitFor(async () => expect((await vault.tagSchemas())[0]).toMatchObject({ properties: [{ key: "size" }, { key: "date", type: "date" }], views: [{ name: "Days", type: "calendar", date: "date" }] }));
    await waitFor(() => expect(cell(today)).toBeTruthy());
  });
});
