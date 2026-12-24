// The date field: what is typed is understood or refused, never something else saved.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

  it("is nothing when it cannot be read whole", () => {
    expect(["soon", "2026-13-45", "31 feb", "15:00", "tomorrow 15:00", "this week"].map((t) => value(t))).toEqual([null, null, null, null, null, null]);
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
    expect(screen.getByRole("status").textContent).toContain("25");
    expect(onChange).not.toHaveBeenCalled();
    key("Enter");
    expect(onChange.mock.calls).toEqual([["2026-12-25"]]);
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

  it("keeps the time of a value whose day is picked, and clears", () => {
    const { onChange, input } = field("2026-10-02T09:15");
    fireEvent.click(input);
    fireEvent.click(document.querySelector('[data-day="2026-10-08"]')!);
    fireEvent.click(input);
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(onChange.mock.calls).toEqual([["2026-10-08T09:15"], [null]]);
  });
});
