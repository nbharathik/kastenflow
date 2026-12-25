// What could once only be made from a view or the sidebar is made from the
// box too, wherever the person is.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import { useShell } from "../../../lib/store";
import { useSidebarShown } from "../../../shell/sidebar/shown";
import { KEY_SECTIONS } from "../../shortcuts/catalog";
import { TagsHome } from "../../tags/TagsHome";
import { MemoryVault } from "../preview/memory-vault";
import { usePrefs } from "../prefs";
import { useWorkspace } from "../store";
import { derive } from "../store-layout";
import { initialLayout } from "../tabs";
import { COMMANDS } from "./commands";

const run = (id: string) => act(() => COMMANDS.find((c) => c.id === id)!.run());

beforeEach(() => {
  localStorage.clear();
  useWorkspace.setState({ client: new MemoryVault({}), ready: true, notes: [], ...derive(initialLayout()), stack: [], recent: [], toasts: [] });
  useShell.setState({ sidebarOpen: true, namingProject: false });
});
afterEach(cleanup);

it("lists each with the keys a person can set", () => {
  const listed = KEY_SECTIONS.flatMap((s) => s.ids);
  for (const id of ["new-project", "new-studio", "new-collection", "new-tag", "new-chat"]) {
    expect(COMMANDS.some((c) => c.id === id)).toBe(true);
    expect(listed).toContain(id);
  }
});

it("asks for a new tag's name in the Tag Database it opens, once", () => {
  run("new-tag");
  expect(useWorkspace.getState().place).toEqual({ view: "tags" });
  render(<TagsHome />);
  fireEvent.keyDown(screen.getByRole("textbox", { name: "New tag name" }), { key: "Escape" });
  expect(screen.queryByRole("textbox", { name: "New tag name" })).toBeNull();
  cleanup();
  render(<TagsHome />);
  expect(screen.queryByRole("textbox", { name: "New tag name" })).toBeNull();
});

it("shows the sidebar for a new project's name, also in a deck that hides it", () => {
  usePrefs.getState().set({ hideSidebarInDecks: true });
  useWorkspace.getState().go({ view: "slides", path: "library/talk.deck" });
  const Shown = () => <p>{useSidebarShown() ? "shown" : "hidden"}</p>;
  render(<Shown />);
  expect(screen.getByText("hidden")).toBeTruthy();
  run("new-project");
  expect(screen.getByText("shown")).toBeTruthy();
  act(() => useShell.getState().nameProject(false));
  expect(screen.getByText("hidden")).toBeTruthy();
});
