// A choice is made as it is pressed, once, and with the keyboard as ever.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { Tabs } from "./Tabs";

afterEach(cleanup);

it("switches on the press and not again on the click that follows", () => {
  const onChange = vi.fn();
  render(<Tabs label="Parts" value="a" onChange={onChange} tabs={[{ value: "a", label: "A" }, { value: "b", label: "B" }]} />);
  const tab = screen.getByRole("tab", { name: "B" });
  fireEvent.pointerDown(tab, { button: 0, pointerType: "mouse" });
  expect(onChange).toHaveBeenCalledWith("b");
  fireEvent.click(tab, { detail: 1 });
  expect(onChange).toHaveBeenCalledTimes(1);
  // Enter, Space and screen readers send a click with no press before it.
  fireEvent.click(tab, { detail: 0 });
  expect(onChange).toHaveBeenCalledTimes(2);
});

it("waits for the tap to end on a touch screen, where a finger may be scrolling", () => {
  const onChange = vi.fn();
  render(<Tabs label="Parts" value="a" onChange={onChange} tabs={[{ value: "a", label: "A" }, { value: "b", label: "B" }]} />);
  fireEvent.pointerDown(screen.getByRole("tab", { name: "B" }), { button: 0, pointerType: "touch" });
  expect(onChange).not.toHaveBeenCalled();
});
