// The date field: what is typed is understood or refused, never something else saved.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useWorkspace } from "../features/workspace/store";
import { readTyped } from "../lib/typed-day";
import { DateField } from "./DateField";

// Thursday 24 December 2026, late in the evening.
const NOW = new Date(2026, 11, 24, 23, 30);
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOW }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("a typed day", () => {
  const value = (text: string, options = {}) => readTyped(text, { now: NOW, ...options })?.value ?? null;

  it("is read as people write it", () => {
    expect(["2 oct", "tomorrow", "next friday", "in 3 weeks", "2026-10-02"].map((t) => value(t))).toEqual(["2027-10-02", "2026-12-25", "2027-01-01", "2027-01-14", "2026-10-02"]);
    expect(value("tomorrow 15:00", { time: true })).toBe("2026-12-25T15:00");
    expect(value("this week", { words: true })).toBe("this-week");
  });

  it("is the last one where a day something was made is asked for", () => {
    expect(["1 sep", "25 dec", "24 dec", "friday", "29 feb", "2 days ago", "a week ago"].map((t) => value(t, { past: true }))).toEqual(["2026-09-01", "2025-12-25", "2026-12-24", "2026-12-18", "2024-02-29", "2026-12-22", "2026-12-17"]);
  });

  it("is read in the other ways people say it", () => {
    const said = ["2 oct 26", "next month", "next year", "in three weeks", "in a year", "in 2 years", "the 5th", "24th", "3 days", "two weeks", "day after tomorrow"];
    expect(said.map((t) => value(t))).toEqual(["2026-10-02", "2027-01-01", "2027-01-01", "2027-01-14", "2027-12-24", "2028-12-24", "2027-01-05", "2026-12-24", "2026-12-27", "2027-01-07", "2026-12-26"]);
    expect(["3 days", "the 5th", "the 31st", "last month"].map((t) => value(t, { past: true }))).toEqual(["2026-12-21", "2026-12-05", "2026-10-31", "2026-11-01"]);
  });

  it("at the end of a range is the first one after its start, where the last one is before it", () => {
    const end = (text: string, after: string) => value(text, { past: true, after });
    expect([end("31 dec", "2026-12-01"), end("10 dec", "2026-12-01"), end("friday", "2026-12-20"), end("31 dec", "2025-01-01")]).toEqual(["2026-12-31", "2026-12-10", "2026-12-25", "2025-12-31"]);
    // A day that says which it is stays that day, though the range is backwards then.
    expect([end("yesterday", "2027-01-05"), end("31 dec 2025", "2026-12-01")]).toEqual(["2026-12-23", "2025-12-31"]);
  });

  it("is nothing when it cannot be read whole", () => {
    expect(["soon", "2026-13-45", "31 feb", "15:00", "tomorrow 15:00", "this week", "the 32nd", "3 sheep"].map((t) => value(t))).toEqual([null, null, null, null, null, null, null, null]);
  });
});

describe("DateField", () => {
  function field(value = "2026-10-02") {
    const onChange = vi.fn();
    render(<DateField label="Due" value={value} onChange={onChange} />);
    const input = screen.getByRole("combobox", { name: "Due" });
    fireEvent.focus(input);
    const type = (text: string) => fireEvent.change(input, { target: { value: text } });
    return { onChange, input, type, key: (key: string) => fireEvent.keyDown(input, { key }) };
  }

  it("says what it understood, and saves on Enter", () => {
    const { onChange, type, key } = field();
    type("tomorrow");
    expect(document.querySelector(".ui-days-says")!.textContent).toContain("25");
    expect(onChange).not.toHaveBeenCalled();
    key("Enter");
    expect(onChange.mock.calls).toEqual([["2026-12-25"]]);
  });

  it("keeps the time when another day is typed, and says so; the same day alone takes it away", () => {
    const onChange = vi.fn();
    render(<DateField time label="Due" value="2026-10-02T09:15" onChange={onChange} />);
    const input = screen.getByRole("combobox", { name: "Due" });
    const type = (text: string) => {
      fireEvent.change(input, { target: { value: text } });
      const says = document.querySelector(".ui-days-says")!.textContent;
      fireEvent.keyDown(input, { key: "Enter" });
      return says;
    };
    expect(type("5 oct")).toMatch(/9:15/);
    expect(onChange).toHaveBeenLastCalledWith("2027-10-05T09:15");
    type("2026-10-02");
    expect(onChange).toHaveBeenLastCalledWith("2026-10-02");
    type("tomorrow 15:00");
    expect(onChange).toHaveBeenLastCalledWith("2026-12-25T15:00");
  });

  it("goes on from the letter that opened it", () => {
    const onChange = vi.fn();
    render(<DateField autoFocus seed="t" label="Due" value="2026-10-02" onChange={onChange} />);
    const input = screen.getByRole<HTMLInputElement>("combobox", { name: "Due" });
    expect([input.value, input.selectionStart, input.selectionEnd]).toEqual(["t", 1, 1]);
    fireEvent.change(input, { target: { value: "today" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("2026-12-24");
  });

  it("saves nothing for Escape or for words that are no day", () => {
    const { onChange, input, type, key } = field();
    type("soon");
    key("Enter");
    fireEvent.blur(input);
    type("tomorrow");
    key("Escape");
    fireEvent.blur(input);
    cleanup();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("says once that nothing was saved, and shows it in the field, when it is left with words that are no day", () => {
    useWorkspace.setState({ toasts: [] });
    const { onChange, input, type } = field();
    type("31 nov");
    expect(input.className).not.toContain("is-unread");
    fireEvent.blur(input);
    fireEvent.blur(input);
    expect(input.className).toContain("is-unread");
    cleanup();
    expect(useWorkspace.getState().toasts.map((t) => t.text)).toEqual(["“31 nov” is no day that can be read, so nothing was saved"]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps the time of a value whose day is picked, and clears", () => {
    const { onChange, input } = field("2026-10-02T09:15");
    fireEvent.click(input);
    fireEvent.click(document.querySelector('[data-day="2026-10-08"]')!);
    fireEvent.click(input);
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(onChange.mock.calls).toEqual([["2026-10-08T09:15"], [null]]);
  });
});
