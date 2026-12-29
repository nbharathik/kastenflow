// The parts that are pressed and that move by themselves, drawn in a widget
// whose text comes back late, as from a page.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useWorkspace } from "../../../workspace/store";
import { closeTimers } from "../../data/timers";
import { change } from "../../model/change";
import { read } from "../../model/read";
import { WidgetContext, type WidgetHost } from "../host";
import { ButtonPart } from "./Button";
import { ClockPart } from "./Clock";
import { differenceTo } from "./clock-time";
import { CountdownPart } from "./Countdown";
import { momentIn, until } from "./countdown-time";
import { CounterPart } from "./Counter";
import { HabitPart } from "./Habit";
import { inARow } from "./habit-days";
import { ProgressPart } from "./Progress";

const KINDS = { button: ButtonPart, clock: ClockPart, countdown: CountdownPart, counter: CounterPart, habit: HabitPart, progress: ProgressPart };

const sent: { gather?: boolean }[] = [];
let source = "";

/** Draws one part; what it changes comes back after `late` milliseconds. */
function Widget({ text, late, host = {} }: { text: string; late: number; host?: Partial<WidgetHost> }) {
  const [shown, setShown] = useState(text);
  source = shown;
  const { part } = read(shown);
  const Kind = KINDS[part!.kind as keyof typeof KINDS];
  const all: WidgetHost = {
    place: "page",
    editable: true,
    pagePath: "library/home.md",
    pageBody: () => "",
    source: () => shown,
    replace: () => {},
    change: (path, changes, how = {}) => {
      sent.push(how);
      setTimeout(() => setShown((now) => change(now, path, changes)), late);
    },
    ...host,
  };
  return (
    <WidgetContext.Provider value={{ host: all, root: part!, valueOf: () => undefined, resultOf: () => undefined, outer: { get: () => undefined, column: () => undefined }, tell: () => {} }}>
      <Kind part={part!} />
    </WidgetContext.Provider>
  );
}
const draw = (text: string, late = 50, host?: Partial<WidgetHost>) => render(<Widget text={text} late={late} host={host} />);
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const button = (name: string | RegExp) => screen.getByRole("button", { name });

beforeEach(() => {
  sent.length = 0;
  localStorage.clear();
  closeTimers();
  useWorkspace.setState({ toasts: [] });
  vi.useFakeTimers({ now: new Date(2026, 11, 8, 12) });
});
afterEach(() => {
  cleanup();
  closeTimers();
  vi.useRealTimers();
});

describe("a counter", () => {
  it("ends ten higher after ten quick clicks, each gathered", () => {
    draw("counter: Water\nvalue: 3\ngoal: 20");
    const plus = button("Add 1 to Water");
    for (let i = 0; i < 10; i++) fireEvent.click(plus);
    expect(screen.getByRole("spinbutton").getAttribute("aria-valuenow")).toBe("13");
    expect(sent).toEqual(Array.from({ length: 10 }, () => ({ gather: true })));
    pass(100);
    expect(source).toContain("value: 13");
    expect(screen.getByRole("spinbutton").getAttribute("aria-valuenow")).toBe("13");
    expect(screen.getByText("13 of 20")).toBeTruthy();
  });

  it("counts on while it is held, up to its largest", () => {
    draw("counter: Water\nvalue: 0,5\nstep: 0.1\nmax: 0.8", 0);
    const plus = button("Add 0.1 to Water");
    fireEvent.pointerDown(plus, { button: 0, pointerType: "mouse" });
    pass(3000);
    fireEvent.pointerUp(plus);
    fireEvent.click(plus, { detail: 1 });
    pass(10);
    expect(source).toContain("value: 0.8");
    expect(plus.getAttribute("aria-disabled")).toBe("true");
  });

  it("is a number for the keyboard, and takes one that is typed", () => {
    draw("counter: Water\nvalue: 3", 0);
    const number = screen.getByRole("spinbutton");
    fireEvent.keyDown(number, { key: "PageUp" });
    fireEvent.keyDown(number, { key: "ArrowDown" });
    pass(1);
    expect(source).toContain("value: 12");
    fireEvent.keyDown(number, { key: "Enter" });
    const field = screen.getByRole("textbox");
    fireEvent.change(field, { target: { value: "1,5" } });
    fireEvent.keyDown(field, { key: "Enter" });
    pass(1);
    expect(source).toContain("value: 1.5");
    expect(document.activeElement).toBe(screen.getByRole("spinbutton"));
  });

  it("goes back to the note's number when a change does not arrive", () => {
    draw("counter: Water\nvalue: 3", 0, { change: () => {} });
    fireEvent.click(button("Add 1 to Water"));
    expect(screen.getByRole("spinbutton").textContent).toBe("4");
    pass(3000);
    expect(screen.getByRole("spinbutton").textContent).toBe("3");
  });
});

describe("a timer", () => {
  const TEXT = "countdown: Tea\ntimer: 5m\ndone: Tea is ready";
  const toasts = () => useWorkspace.getState().toasts.map((t) => t.text);

  it("goes on while its page and the app are closed", () => {
    const { unmount } = draw(TEXT);
    fireEvent.click(button("Start"));
    pass(60_000);
    expect(screen.getByRole("timer").textContent).toBe("4:00");
    unmount();
    closeTimers();
    pass(60_000);
    draw(TEXT);
    expect(screen.getByRole("timer").textContent).toBe("3:00");
    expect(source).toBe(TEXT);
  });

  it("says once that it is over, also when its page is not shown", () => {
    const { unmount } = draw(TEXT);
    fireEvent.click(button("Start"));
    unmount();
    pass(400_000);
    expect(toasts()).toEqual(["Tea is ready"]);
    draw(TEXT);
    expect(screen.getByText("Tea is ready")).toBeTruthy();
    expect(toasts()).toHaveLength(1);
  });

  it("stops and goes on", () => {
    draw(TEXT);
    fireEvent.click(button("Start"));
    pass(30_000);
    fireEvent.click(button("Pause"));
    pass(600_000);
    expect(screen.getByRole("timer").textContent).toBe("4:30");
    fireEvent.click(button("Go on"));
    pass(10_000);
    expect(screen.getByRole("timer").textContent).toBe("4:20");
  });
});

describe("a habit", () => {
  it("ticks a day with Space, is one stop for Tab, and counts the week", () => {
    draw("habit: Read\ngoal: 5\ndone: 2026-12-07", 0);
    const stops = () => screen.getAllByRole("button").filter((el) => el.tabIndex === 0);
    expect(stops()).toHaveLength(1);
    expect(stops()[0]!.getAttribute("aria-current")).toBe("date");
    fireEvent.click(stops()[0]!);
    pass(1);
    expect(source).toContain("done: 2026-12-07, 2026-12-08");
    expect(screen.getByText("2 of 5 this week · 2 in a row")).toBeTruthy();
    fireEvent.keyDown(stops()[0]!, { key: "ArrowLeft" });
    expect(stops().map((el) => el.dataset.day)).toEqual(["2026-12-01"]);
  });

  it("counts a row that today does not break yet", () => {
    expect(inARow(new Set(["2026-12-06", "2026-12-07"]), "2026-12-08")).toBe(2);
    expect(inARow(new Set(["2026-12-06"]), "2026-12-08")).toBe(0);
  });
});

describe("the time", () => {
  it("says so when there is no such zone, and shows the others", () => {
    draw("clock\nzone: Home = Europe/Berlin\nzone: Moon = Moon/Base");
    expect(screen.getByText("No time zone called “Moon/Base”")).toBeTruthy();
    expect(screen.getByRole("img", { name: /^Home, / })).toBeTruthy();
    // 330 minutes ahead of UTC all year; here is wherever the tests run.
    const minutes = 330 + new Date().getTimezoneOffset();
    const [h, min] = [Math.floor(Math.abs(minutes) / 60), Math.abs(minutes) % 60];
    const wanted = [h && `${h} h`, min && `${min} min`].filter(Boolean).join(" ");
    expect(differenceTo(Date.now(), "Asia/Kolkata")).toBe(wanted && (minutes < 0 ? "−" : "+") + wanted);
  });

  it("counts days, then hours, then what is past", () => {
    const now = new Date(2026, 11, 8, 12).getTime();
    const big = (text: string) => until(momentIn(text)!, now).big;
    expect(["2027-02-13", "2026-12-09", "2026-12-08", "2026-12-05", "2026-12-08 17:12", "2026-12-08 11:00"].map(big)).toEqual(["67 days", "1 day", "Today", "3 days ago", "5 h 12 min", "1 h ago"]);
    expect(momentIn("2026-02-30")).toBeNull();
  });
});

describe("progress and a button", () => {
  it("is a slider with a number of its own, and counts the page's to-dos else", () => {
    draw("progress: Draft\nvalue: 12\ngoal: 40\nunit: pages", 0);
    fireEvent.change(screen.getByRole("slider", { name: "Draft" }), { target: { value: "20" } });
    pass(1);
    expect(source).toContain("value: 20");
    expect(screen.getByText(/^20 of 40 pages · 50/)).toBeTruthy();
    cleanup();
    draw("progress: This page\nfrom: page", 0, { pageBody: () => "- [x] a\n- [ ] b\n" });
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("50");
  });

  it("asks first in the chat, and does nothing without a page", () => {
    const chat = { place: "chat", pagePath: null } as const;
    draw("button: Log it\ndo: journal line\ntext: Slept well", 0, chat);
    fireEvent.click(button("Log it"));
    expect(screen.getByRole("dialog").textContent).toContain("adds “Slept well” to today's journal");
    cleanup();
    draw("button: Add\ntext: Milk", 0, chat);
    expect(button("Add").getAttribute("aria-disabled")).toBe("true");
    expect(button("Add").title).toBe("Add it to a page first");
  });
});
