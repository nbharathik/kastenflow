// In a narrow window the sidebar does not stand beside the page: it is brought out over it.

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { useShell } from "../../lib/store";
import { putSidebarAway, toggleSidebar, useSidebarAsked, useSidebarShown } from "./shown";

const usual = window.innerWidth;
const setWidth = (width: number) =>
  act(() => {
    window.innerWidth = width;
    window.dispatchEvent(new Event("resize"));
  });
afterEach(() => {
  putSidebarAway();
  cleanup();
  window.innerWidth = usual;
});

it("folds by itself, comes out when asked for, and stands again when there is room", () => {
  useShell.setState({ sidebarOpen: true, focusMode: false });
  const { result } = renderHook(() => ({ beside: useSidebarShown(), over: useSidebarAsked() }));
  expect(result.current).toEqual({ beside: true, over: false });
  setWidth(683);
  expect(result.current).toEqual({ beside: false, over: false });
  act(() => toggleSidebar());
  expect(result.current).toEqual({ beside: false, over: true });
  act(() => toggleSidebar());
  expect(result.current.over).toBe(false);
  // The choice for a wide window is not touched by any of it.
  setWidth(1366);
  expect(result.current).toEqual({ beside: true, over: false });
});
