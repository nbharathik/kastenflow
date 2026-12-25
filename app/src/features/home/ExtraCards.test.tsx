// The parts Home keeps in reserve: the week and the journal.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dayFrom } from "../../lib/dates";
import type { NoteMeta, TaskRow } from "../../lib/vault/types";
import type { CalendarInfo, ExternalEvent } from "../calendar/external/types";
import { useTaskRows } from "../dashboard/task-rows";

let events: ExternalEvent[] = [];
const calendar: CalendarInfo = { id: "c1", name: "Work", color: "teal", refreshMinutes: 30, shown: true, host: "h", masked: "h", lastUpdated: 1, lastChecked: 1, error: null };
vi.mock("../calendar/external/api", () => ({
  canSubscribe: () => true,
  calendarsList: vi.fn(async () => [calendar]),
  calendarEvents: vi.fn(async (from: string, to: string) => ({ events: events.filter((e) => e.end.slice(0, 10) >= from && e.start.slice(0, 10) <= to), truncated: false })),
  calendarRefresh: vi.fn(async () => [calendar]),
  onCalendarsChanged: () => Promise.resolve(() => {}),
}));
import { useFeeds } from "../calendar/external/store";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { forgetWorked, workedOn } from "../workspace/worked";
import { ExtraCard } from "./ExtraCards";
import { Week } from "./Week";

let line = 0;
const todo = (text: string, due: string | null, over: Partial<TaskRow> = {}): TaskRow => ({ path: "library/plans.md", title: "Plans", icon: null, line: line++, done: false, text, due, at: null, ...over });

const day = (iso: string, excerpt = ""): NoteMeta => ({
  path: `journal/${iso.slice(0, 4)}/${iso}.md`,
  id: null,
  title: iso,
  kind: "journal",
  icon: null,
  cover: null,
  parent: null,
  project: null,
  tags: [],
  modified: 1,
  created: null,
  updated: null,
  excerpt,
  words: 0,
  props: {},
  locked: false,
});

const openJournal = vi.fn(async () => {});
const go = vi.fn();
const openPath = vi.fn();
beforeEach(() => {
  openJournal.mockClear();
  go.mockClear();
  useWorkspace.setState({ client: null, notes: [], ...derive(initialLayout()), openJournal, go, openPath });
  useTaskRows.setState({ rows: [] });
  events = [];
  useFeeds.setState({ list: null, version: 0 });
});
afterEach(cleanup);

describe("Home's week", () => {
  const TODAY = "2026-03-11";
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 2, 11, 12) });
    usePrefs.setState({ weekStart: 1 });
    forgetWorked();
  });
  afterEach(() => void vi.useRealTimers());
  const days = (name = "This week") => [...screen.getByRole("group", { name }).querySelectorAll<HTMLElement>("[data-day]")];
  const counts = () => days().map((d) => d.querySelector(".kasten-week-count")?.textContent);

  it("has the seven days of the week, today marked, with what is planned in those ahead", () => {
    useTaskRows.setState({
      rows: [todo("A", "2026-03-12"), todo("B", "2026-03-12"), todo("C", "2026-03-14"), todo("Done", "2026-03-13", { done: true }), todo("Far", "2026-03-20"), todo("Late", "2026-03-10"), todo("None", null)],
    });
    render(<Week />);
    expect(days().map((d) => d.dataset.day)).toEqual(["2026-03-09", "2026-03-10", "2026-03-11", "2026-03-12", "2026-03-13", "2026-03-14", "2026-03-15"]);
    expect(days()[2]!.className).toContain("is-today");
    expect(counts()).toEqual(["", "", "", "2", "", "1", ""]);
    expect(days()[3]!.getAttribute("aria-label")).toMatch(/: 2 to-dos$/);
    expect(days()[5]!.getAttribute("aria-label")).toMatch(/: 1 to-do$/);
    expect(days()[1]!.getAttribute("aria-label")).not.toMatch(/to-do/);
  });

  it("counts the calendar's events with the to-dos, and says which are which", async () => {
    const e = (id: string, start: string, end: string, allDay = false) => ({ calendar: "c1", id, uid: id, title: id, allDay, start, end, location: null, description: null, link: null, tentative: false, zoneGuess: false });
    events = [e("a", "2026-03-12T09:00", "2026-03-12T10:00"), e("b", "2026-03-12T11:00", "2026-03-12T12:00"), e("c", "2026-03-13", "2026-03-13", true)];
    useTaskRows.setState({ rows: [todo("A", "2026-03-12")] });
    render(<Week />);
    await waitFor(() => expect(days()[3]!.getAttribute("aria-label")).toMatch(/: 2 events, 1 to-do$/));
    expect(counts()[3]).toBe("3");
    expect(days()[4]!.getAttribute("aria-label")).toMatch(/: 1 event$/);
  });

  it("says what was worked on in the days that were, and a press lists it to open again", () => {
    const at = (iso: string) => new Date(`${iso}T10:00`).getTime();
    useWorkspace.setState({ notes: [{ ...day("2026-03-01"), path: "library/a.md", title: "Paper", kind: "page" }] });
    workedOn("library/a.md", "wrote", undefined, at("2026-03-04"));
    workedOn("library/a.md", "wrote", undefined, at("2026-03-10"));
    workedOn("library/gone.md", "wrote", undefined, at("2026-03-10"));
    render(<Week />);
    // What is gone is not counted.
    expect(counts()).toEqual(["", "1", "", "", "", "", ""]);
    fireEvent.click(days()[1]!);
    fireEvent.click(screen.getByRole("button", { name: "Paper" }));
    expect(openPath).toHaveBeenCalledWith("library/a.md", "here");
    fireEvent.click(screen.getByRole("button", { name: /^Open the journal of/ }));
    expect(openJournal).toHaveBeenCalledWith("2026-03-10");
    fireEvent.click(screen.getByRole("button", { name: "The week before" }));
    expect(days("Last week").map((d) => d.querySelector(".kasten-week-count")?.textContent)).toEqual(["", "", "1", "", "", "", ""]);
    fireEvent.click(screen.getByRole("button", { name: "The week after" }));
    expect((screen.getByRole("button", { name: "The week after" }) as HTMLButtonElement).disabled).toBe(true);
    expect(days()[2]!.dataset.day).toBe(TODAY);
  });

  it("goes to the Calendar from its link", () => {
    render(<Week />);
    fireEvent.click(screen.getByRole("button", { name: "Calendar" }));
    expect(go).toHaveBeenCalledWith({ view: "calendar" }, "here");
  });
});

describe("Home's journal", () => {
  it("has today's page first, written or not, then the last three days with a line of what they hold", () => {
    useWorkspace.setState({ notes: [day("2020-10-01", "First"), day("2020-10-05"), day("2020-10-03", "Third"), day("2020-10-06", "Sixth"), day("2020-10-02", "Second")] });
    render(<ExtraCard />);
    const lines = () => within(screen.getByRole("region", { name: "Journal" })).getAllByRole("button").filter((b) => b.className.includes("kasten-dash-row"));
    const words = () => lines().map((r) => r.querySelector(".kasten-dash-row-title")?.textContent);
    expect(words()).toEqual(["Write about today", "Sixth", "Nothing written", "Third"]);
    fireEvent.click(lines()[0]!);
    expect(openJournal).toHaveBeenCalled();
    act(() => useWorkspace.setState({ notes: [day(dayFrom(0), "Slept well")] }));
    expect(words()).toEqual(["Slept well"]);
  });

  it("is one line while no day is written", () => {
    render(<ExtraCard />);
    expect(screen.getByRole("region", { name: "Journal" }).textContent).toContain("Write about today");
  });
});
