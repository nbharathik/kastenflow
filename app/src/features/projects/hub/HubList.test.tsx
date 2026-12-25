// The projects as a list: its groups, what a row says, its keys, what is done
// to several at once, and a new project from a name alone.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ProjectSummary } from "../../../lib/vault/project-types";
import { usePeek } from "../../peek/store";
import { usePrefs } from "../../workspace/prefs";
import { useWorkspace } from "../../workspace/store";
import { useTrashRequest } from "../trash/request";
import { mountHub, rowOf, rowTitles, setup, theList } from "./hub-test-kit";
import { garden, NOW, old, photos, summary, taxes, trip } from "./test-support";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  usePeek.setState({ peek: null });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** Mounts the list as a person who never chose a layout sees it, with the keys on `title`. */
async function list(projects: ProjectSummary[], title?: string) {
  const fake = setup(projects, {}, null);
  await mountHub("Project list");
  act(() => theList().focus());
  for (let i = 0; title && i < 20 && rowOf(title).dataset.current === undefined; i++) key("ArrowDown");
  return fake;
}
const key = (name: string, more: object = {}) => {
  fireEvent.keyDown(document.activeElement ?? document.body, { key: name, ...more });
  fireEvent.keyUp(document.activeElement ?? document.body, { key: name });
};
const heads = () => [...theList().querySelectorAll<HTMLElement>(".ui-group-head")].map((head) => head.textContent);

describe("the list", () => {
  it("stands in groups by status, with the archived ones folded at the end", async () => {
    await list([photos, trip, taxes, old]);
    expect(heads()).toEqual(["Active1", "Paused1", "Done1", "Archived1"]);
    expect(rowTitles()).toEqual(["Photo organiser", "Trip", "Taxes"]);
    fireEvent.click(within(theList()).getByRole("button", { name: /^Archived/ }));
    expect(rowTitles()).toContain("Old plans");
  });

  it("says the next step, what is late, the health, how far, and the day it is due", async () => {
    setup([photos, trip], {}, null);
    const notes = useWorkspace.getState().notes;
    useWorkspace.setState({ notes: notes.map((n) => (n.project === "photos" ? { ...n, props: { ...n.props, due: "2026-10-12" } } : n)) });
    await mountHub("Project list");
    const row = within(rowOf("Photo organiser"));
    expect(row.getByText("2 overdue")).toBeTruthy();
    expect(row.getByText("At risk")).toBeTruthy();
    expect(row.getByText("5 of 8")).toBeTruthy();
    expect(row.getByText("due tomorrow")).toBeTruthy();
    expect(within(rowOf("Trip")).queryByText(/overdue/)).toBeNull();
    expect(within(rowOf("Trip")).queryByRole("progressbar")).toBeNull();
    fireEvent.click(row.getByRole("button", { name: "Next: Write importer" }));
    expect(useWorkspace.getState().place.path).toBe("projects/photos/cards/Write importer.md");
  });

  it("opens a project's page on a click and on Enter, and beside on Space", async () => {
    await list([garden, photos], "Photo organiser");
    key(" ");
    expect(usePeek.getState().peek).toEqual({ path: "projects/photos/_project.md", mode: "side" });
    key("Enter");
    expect(useWorkspace.getState().place).toEqual({ view: "page", path: "projects/photos/_project.md" });
    fireEvent.click(rowOf("Garden"));
    expect(useWorkspace.getState().place).toEqual({ view: "page", path: "projects/garden/_project.md" });
  });

  it("pins on P, and gives a project another place with Alt and the arrows", async () => {
    await list([garden, photos], "Garden");
    key("ArrowDown", { altKey: true });
    expect(rowTitles()).toEqual(["Photo organiser", "Garden"]);
    key("p");
    expect(usePrefs.getState().pinnedProjects).toEqual(["garden"]);
    expect(rowTitles()).toEqual(["Garden", "Photo organiser"]);
    // A pinned one keeps to the pinned.
    key("ArrowDown", { altKey: true });
    expect(rowTitles()).toEqual(["Garden", "Photo organiser"]);
  });

  it("changes the status of the one the keys are on with S", async () => {
    const { client } = await list([photos], "Photo organiser");
    key("s");
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Status: Paused" }));
    await waitFor(() => expect(client.setProjectState).toHaveBeenCalledWith("projects/photos/_project.md", { status: "Paused" }));
  });

  it("changes several at once with one notice, and one Undo puts them all back", async () => {
    const { client } = await list([garden, photos], "Garden");
    key("x");
    key("ArrowDown");
    key("x");
    const bar = within(await screen.findByRole("toolbar", { name: "Picked projects" }));
    fireEvent.click(bar.getByRole("button", { name: /^Status/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Status: Done" }));
    await waitFor(() => expect(useWorkspace.getState().toasts.at(-1)?.text).toBe("2 projects are now Done"));
    expect(client.setProjectState).toHaveBeenCalledTimes(2);
    useWorkspace.getState().toasts.at(-1)!.action!.run();
    await waitFor(() => expect(client.setProjectState).toHaveBeenCalledTimes(4));
    expect(client.setProjectState).toHaveBeenLastCalledWith(expect.any(String), { status: null });
  });

  it("sets the day of the next review with D", async () => {
    const { client } = await list([photos], "Photo organiser");
    key("d");
    fireEvent.click(screen.getByRole("menuitem", { name: /^In a week/ }));
    await waitFor(() => expect(client.setProjectState).toHaveBeenCalledWith("projects/photos/_project.md", { reviewAfter: "2026-10-18" }));
  });

  it("asks before the trash on Del, for one and for several", async () => {
    await list([garden, photos], "Garden");
    key("Delete");
    expect(useTrashRequest.getState().request).toEqual({ path: "projects/garden/_project.md" });
    useTrashRequest.getState().close();
    key("a", { ctrlKey: true });
    key("Delete");
    expect(screen.getByRole("alertdialog", { name: "Move 2 projects to the trash?" })).toBeTruthy();
    expect(useTrashRequest.getState().request).toBeNull();
  });
});

describe("a new project", () => {
  it("is a name and Enter: made, opened, and nothing asked", async () => {
    const { client } = await list([photos]);
    key("c");
    const field = screen.getByRole("textbox", { name: "Project name" });
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "Thesis" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(client.create).toHaveBeenCalledWith(expect.objectContaining({ kind: "project", title: "Thesis", template: null })));
    await waitFor(() => expect(useWorkspace.getState().toasts.at(-1)?.text).toBe("Created “Thesis”"));
    expect(useWorkspace.getState().toasts.at(-1)?.action?.label).toBe("Undo");
    expect(useWorkspace.getState().place.view).toBe("page");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Project name" })).toBeNull();
  });

  it("is not made on Escape, nor without a name", async () => {
    const { client } = await list([summary("trip")]);
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    const field = screen.getByRole("textbox", { name: "Project name" });
    fireEvent.change(field, { target: { value: "Nope" } });
    fireEvent.keyDown(field, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Project name" }), { key: "Enter" });
    expect(screen.queryByRole("textbox", { name: "Project name" })).toBeNull();
    expect(client.create).not.toHaveBeenCalled();
  });
});
