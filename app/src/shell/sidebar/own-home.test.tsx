// With a page in the place of Home, the sidebar's Home row leads to it and is the marked one there.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, afterEach, expect, it } from "vitest";

import { MemoryVault } from "../../features/workspace/preview/memory-vault";
import { useWorkspace } from "../../features/workspace/store";
import { derive } from "../../features/workspace/store-layout";
import { initialLayout } from "../../features/workspace/tabs";
import { ViewList } from "./ViewList";

beforeEach(async () => {
  localStorage.clear();
  useWorkspace.setState({ ...derive(initialLayout()), notes: [], recent: [], toasts: [], ready: false });
  const files = { "library/home.md": "---\ntitle: My Home\nprops:\n  home: true\n---\n", "library/a.md": "---\ntitle: Alpha\n---\n" };
  await useWorkspace.getState().connect({ client: new MemoryVault(files) });
});
afterEach(cleanup);

it("marks Home while one is on that page, and goes there from another", () => {
  render(<ViewList onBelow={() => {}} />);
  const home = screen.getByRole("button", { name: "Home" });
  expect(home.getAttribute("aria-current")).toBe("page");
  act(() => useWorkspace.getState().openPath("library/a.md"));
  expect(home.getAttribute("aria-current")).toBeNull();
  act(() => void fireEvent.click(home));
  expect(useWorkspace.getState().place).toEqual({ view: "page", path: "library/home.md" });
  expect(home.getAttribute("aria-current")).toBe("page");
});
