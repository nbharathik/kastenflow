// The menu of a view in the sidebar, by keys: the keys stay among the views when one is unpinned.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import { ViewList } from "./ViewList";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const view = (name: string) => screen.getByRole("button", { name });

it("goes on to the view that took the place of one that was unpinned", async () => {
  render(<ViewList onBelow={() => {}} />);
  act(() => view("Tasks").focus());
  fireEvent.contextMenu(view("Tasks"));
  const unpin = await screen.findByRole("menuitem", { name: "Unpin from the sidebar" });
  act(() => unpin.focus());
  await act(async () => fireEvent.click(unpin));
  expect(screen.queryByRole("button", { name: "Tasks" })).toBeNull();
  expect(document.activeElement).toBe(view("Calendar"));
});

it("offers the ways to open Home, which cannot be unpinned or moved", async () => {
  render(<ViewList onBelow={() => {}} />);
  fireEvent.contextMenu(view("Home"));
  expect(await screen.findByRole("menuitem", { name: /^Open in new tab/ })).toBeTruthy();
  expect(screen.queryByRole("menuitem", { name: /pin/i })).toBeNull();
});
