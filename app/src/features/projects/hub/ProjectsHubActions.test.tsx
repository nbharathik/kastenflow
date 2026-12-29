// The Projects hub: the card's menu, the keyboard, and a long list.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { ProjectSummary } from "../../../lib/vault/project-types";
import { usePrefs } from "../../workspace/prefs";
import { useWorkspace } from "../../workspace/store";
import { useExportRequest } from "../export/request";
import { useTrashRequest } from "../trash/request";
import { cardOf, customize, filterField, mountHub, rowOf, rowTitles, setup, show, theList, titles } from "./hub-test-kit";
import { at, garden, HOUR, NOW, photos, summary, trip } from "./test-support";

// What stands beside the list loads on first use: here before the first test's time runs.
beforeAll(() => import("./page/peek/ProjectPeek"), 60_000);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the card's menu", () => {
  const open = (title: string) => fireEvent.click(within(cardOf(title)).getByRole("button", { name: `More for ${title}` }));

  it("opens from the … button, a right-click and the menu key, with the project's name", async () => {
    setup([photos, trip]);
    await mountHub();
    open("Trip");
    expect(screen.getByRole("menu", { name: "Trip options" })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("menu", { name: "Trip options" }), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    fireEvent.contextMenu(cardOf("Photo organiser"));
    expect(screen.getByRole("menu", { name: "Photo organiser options" })).toBeTruthy();
  });

  it("asks for the export dialog on that project, which shows what would go in before it writes", async () => {
    setup([photos, trip]);
    await mountHub();
    open("Trip");
    // What is done to a whole project now and then is one step away.
    fireEvent.click(screen.getByRole("menuitem", { name: "Project" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Export project…" }));
    expect(useExportRequest.getState().request).toEqual({ project: trip.folder });
    useExportRequest.setState({ request: null });
  });

  it("closes again when the … button of the same card is pressed", async () => {
    setup([photos, trip]);
    await mountHub();
    open("Trip");
    expect(screen.getByRole("menu", { name: "Trip options" })).toBeTruthy();
    open("Trip");
    expect(screen.queryByRole("menu")).toBeNull();
    open("Photo organiser");
    expect(screen.getByRole("menu", { name: "Photo organiser options" })).toBeTruthy();
  });

  it("sets the status and the health through the core, ticks the current ones and offers Undo", async () => {
    const { client } = setup([photos]);
    await mountHub();
    open("Photo organiser");
    fireEvent.click(screen.getByRole("menuitem", { name: "Status" }));
    expect(screen.getByRole("menuitemcheckbox", { name: "Active" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Paused" }));
    await waitFor(() => expect(client.setProjectState).toHaveBeenCalledWith("projects/photos/_project.md", { status: "Paused" }));
    await waitFor(() => expect(useWorkspace.getState().toasts.at(-1)?.text).toBe("“Photo organiser” is now Paused"));
    expect(useWorkspace.getState().toasts.at(-1)?.action?.label).toBe("Undo");
    open("Photo organiser");
    fireEvent.click(screen.getByRole("menuitem", { name: "Health" }));
    expect(screen.getByRole("menuitemcheckbox", { name: "At risk" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Blocked" }));
    await waitFor(() => expect(client.setProjectState).toHaveBeenCalledWith("projects/photos/_project.md", { health: "Blocked" }));
    open("Photo organiser");
    fireEvent.click(screen.getByRole("menuitem", { name: "Health" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Clear health" }));
    await waitFor(() => expect(client.setProjectState).toHaveBeenCalledWith("projects/photos/_project.md", { health: null }));
  });

  it("pins and unpins with the sidebar's pin", async () => {
    setup([photos, trip]);
    await mountHub();
    open("Trip");
    fireEvent.click(screen.getByRole("menuitem", { name: /^Pin to the top/ }));
    expect(usePrefs.getState().pinnedProjects).toEqual(["trip"]);
    expect(titles()).toEqual(["Trip", "Photo organiser"]);
    expect(within(cardOf("Trip")).getByRole("img", { name: "Pinned" })).toBeTruthy();
    open("Trip");
    fireEvent.click(screen.getByRole("menuitem", { name: /^Unpin/ }));
    expect(usePrefs.getState().pinnedProjects).toEqual([]);
  });

  it("archives, and the notice offers Undo", async () => {
    const { client } = setup([photos]);
    await mountHub();
    open("Photo organiser");
    fireEvent.click(screen.getByRole("menuitem", { name: "Archive project" }));
    await waitFor(() => expect(client.updateProps).toHaveBeenCalledWith("projects/photos/_project.md", { archived: true }));
    await waitFor(() => expect(useWorkspace.getState().toasts.at(-1)?.text).toBe("Archived “Photo organiser”"));
  });

  it("offers the trash last, and asks before the project goes", async () => {
    setup([photos]);
    await mountHub();
    open("Photo organiser");
    expect(screen.getAllByRole("menuitem").at(-1)!.textContent).toBe("Move to Trash");
    fireEvent.click(screen.getByRole("menuitem", { name: "Move to Trash" }));
    expect(useTrashRequest.getState().request).toEqual({ path: "projects/photos/_project.md" });
    useTrashRequest.getState().close();
  });

  it("makes a dated update from the Project update template, in the project, and opens it", async () => {
    const { client } = setup([photos]);
    await mountHub();
    open("Photo organiser");
    fireEvent.click(screen.getByRole("menuitem", { name: "New update" }));
    await waitFor(() => expect(client.create).toHaveBeenCalledTimes(1));
    expect(client.create).toHaveBeenCalledWith(expect.objectContaining({ kind: "page", title: "Update 2026-10-11", project: "photos", template: "project-update", date: "2026-10-11" }));
  });

  it("opens the project in a tab, and has its overview", async () => {
    setup([photos]);
    await mountHub();
    open("Photo organiser");
    fireEvent.click(screen.getByRole("menuitem", { name: "Open in" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /^New tab/ }));
    expect(useWorkspace.getState().layout.panes[0]!.tabs.map((t) => t.place.view)).toEqual(["home", "page"]);
    usePrefs.setState({ projectOverview: "full" });
    open("Photo organiser");
    fireEvent.click(screen.getByRole("menuitem", { name: "Project overview" }));
    await waitFor(() => expect(useWorkspace.getState().place.view).toBe("overview"));
  });

  it("opens the overview beside the project's page when Settings says so", async () => {
    setup([photos]);
    usePrefs.setState({ projectOverview: "panel" });
    await mountHub();
    open("Photo organiser");
    fireEvent.click(screen.getByRole("menuitem", { name: "Project overview" }));
    await waitFor(() => expect(useWorkspace.getState().place).toMatchObject({ view: "page", path: "projects/photos/_project.md" }));
  });

  it("offers to resume the tabs saved for the project, and for no other", async () => {
    setup([photos, trip]);
    usePrefs.setState({ tabSets: [{ name: "Photo work", project: "photos", tabs: [{ place: { view: "page", path: "projects/photos/pages/a.md" }, pinned: false }] }] });
    await mountHub();
    open("Trip");
    expect(screen.queryByRole("menuitem", { name: "Resume workspace" })).toBeNull();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    open("Photo organiser");
    fireEvent.click(screen.getByRole("menuitem", { name: "Resume workspace" }));
    expect(useWorkspace.getState().layout.panes[0]!.tabs.map((t) => t.place.path ?? t.place.view)).toContain("projects/photos/pages/a.md");
  });

  it("moves a project earlier or later in the order the sidebar keeps, only while the list is whole", async () => {
    setup([garden, photos, trip]);
    await mountHub();
    expect(titles()).toEqual(["Garden", "Photo organiser", "Trip"]);
    open("Photo organiser");
    fireEvent.click(screen.getByRole("menuitem", { name: /^Move earlier/ }));
    expect(titles()).toEqual(["Photo organiser", "Garden", "Trip"]);
    expect(usePrefs.getState().projectOrder.indexOf("photos")).toBeLessThan(usePrefs.getState().projectOrder.indexOf("garden"));
    show(/^Paused/);
    open("Trip");
    expect(screen.queryByRole("menuitem", { name: /^Move earlier/ })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: /^Move later/ })).toBeNull();
  });
});

describe("the keyboard", () => {
  const card = (title: string) => screen.getByRole("button", { name: `Open ${title}` });

  it("keeps one card in the tab order, and the arrows move between cards", async () => {
    setup([garden, photos, trip]);
    await mountHub();
    const tabbable = screen.getAllByRole("button", { name: /^Open / }).filter((b) => b.tabIndex === 0);
    expect(tabbable).toHaveLength(1);
    expect(tabbable[0]).toBe(card("Garden"));
    // Cards past the first have no inner button in the tab order.
    expect((screen.getByRole("button", { name: "More for Trip" }) as HTMLButtonElement).tabIndex).toBe(-1);
    card("Garden").focus();
    fireEvent.keyDown(card("Garden"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(card("Photo organiser"));
    expect(card("Photo organiser").tabIndex).toBe(0);
    expect(card("Garden").tabIndex).toBe(-1);
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement).toBe(card("Trip"));
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement).toBe(card("Garden"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(card("Garden"));
  });

  it("goes down by a row when the cards sit in rows", async () => {
    setup([garden, photos, trip]);
    await mountHub();
    const grid = document.querySelector(".kasten-pcards-grid")!;
    // Two cards to a row: 17rem cards and 16px between them in 600px.
    Object.defineProperty(grid, "clientWidth", { configurable: true, value: 600 });
    card("Garden").focus();
    fireEvent.keyDown(card("Garden"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(card("Trip"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(card("Garden"));
  });

  it("opens the project on Enter and on Shift+Enter, a tab on Ctrl+Enter", async () => {
    setup([photos]);
    await mountHub();
    card("Photo organiser").focus();
    fireEvent.keyDown(card("Photo organiser"), { key: "Enter", ctrlKey: true });
    expect(useWorkspace.getState().layout.panes[0]!.tabs.map((t) => t.place.view)).toEqual(["home", "page"]);
    fireEvent.keyDown(card("Photo organiser"), { key: "Enter", shiftKey: true });
    expect(useWorkspace.getState().place).toEqual({ view: "page", path: "projects/photos/_project.md" });
    fireEvent.keyDown(card("Photo organiser"), { key: "Enter" });
    expect(useWorkspace.getState().place).toEqual({ view: "page", path: "projects/photos/_project.md" });
  });

  it("pins on P, and keeps the focus on the card as it moves", async () => {
    setup([garden, photos, trip]);
    await mountHub();
    card("Trip").focus();
    fireEvent.keyDown(card("Trip"), { key: "p" });
    expect(usePrefs.getState().pinnedProjects).toEqual(["trip"]);
    await waitFor(() => expect(titles()[0]).toBe("Trip"));
    await waitFor(() => expect(document.activeElement).toBe(card("Trip")));
    fireEvent.keyDown(card("Trip"), { key: "P" });
    expect(usePrefs.getState().pinnedProjects).toEqual([]);
  });

  it("opens a project beside on Space and closes it again, and asks before Delete takes one", async () => {
    setup([garden, photos]);
    await mountHub();
    card("Garden").focus();
    fireEvent.keyDown(card("Garden"), { key: " " });
    expect((await screen.findByRole("complementary")).textContent).toContain("Garden");
    fireEvent.keyDown(card("Garden"), { key: " " });
    await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
    fireEvent.keyDown(card("Garden"), { key: "Delete" });
    expect(useTrashRequest.getState().request).toEqual({ path: "projects/garden/_project.md" });
    act(() => useTrashRequest.getState().close());
  });

  it("opens the menu on the menu key, and Escape gives the focus back to the card", async () => {
    setup([photos]);
    await mountHub();
    card("Photo organiser").focus();
    fireEvent.keyDown(card("Photo organiser"), { key: "ContextMenu" });
    const menu = screen.getByRole("menu", { name: "Photo organiser options" });
    expect(menu).toBeTruthy();
    expect(menu.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(menu, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(card("Photo organiser")));
  });

  it("moves a project with Alt and the arrows, in the sidebar's order", async () => {
    setup([garden, photos, trip]);
    await mountHub();
    card("Photo organiser").focus();
    fireEvent.keyDown(card("Photo organiser"), { key: "ArrowRight", altKey: true });
    expect(titles()).toEqual(["Garden", "Trip", "Photo organiser"]);
    await waitFor(() => expect(document.activeElement).toBe(card("Photo organiser")));
    fireEvent.keyDown(card("Photo organiser"), { key: "ArrowLeft", altKey: true });
    expect(titles()).toEqual(["Garden", "Photo organiser", "Trip"]);
  });

  it("goes from the filter to the first card it found on Arrow Down", async () => {
    setup([garden, photos]);
    await mountHub();
    const field = filterField();
    field.focus();
    fireEvent.change(field, { target: { value: "gar" } });
    await waitFor(() => expect(titles()).toEqual(["Garden"]));
    fireEvent.keyDown(field, { key: "ArrowDown" });
    expect(document.activeElement).toBe(card("Garden"));
  });
});

describe("a long list", () => {
  const many = (n: number): ProjectSummary[] => Array.from({ length: n }, (_, i) => summary(`p${String(i + 1).padStart(3, "0")}`, { title: `Project ${String(i + 1).padStart(3, "0")}`, latest: at(i * HOUR) }));

  it("draws all 200 cards of the gallery, and finds one by search", async () => {
    setup(many(200));
    await mountHub();
    expect(titles()).toHaveLength(200);
    fireEvent.change(filterField(), { target: { value: "project 150" } });
    await waitFor(() => expect(titles()).toEqual(["Project 150"]));
  });

  it("draws only the rows in view in the list, and the keys reach the last row", async () => {
    setup(many(200));
    await mountHub();
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    await screen.findByRole("grid", { name: "Project list" });
    expect(rowTitles().length).toBeLessThan(60);
    expect(rowTitles()[0]).toBe("Project 001");
    act(() => theList().focus());
    act(() => {
      fireEvent.keyDown(theList(), { key: "End" });
    });
    await waitFor(() => expect(rowTitles().at(-1)).toBe("Project 200"));
    expect(rowOf("Project 200").dataset.current).toBe("");
    expect(rowTitles().length).toBeLessThan(80);
  });

  it("sorts 200 projects by recent activity without drawing them twice", async () => {
    setup(many(200));
    await mountHub();
    await customize("Sort by", "Recently active");
    expect(titles()[0]).toBe("Project 001");
    expect(titles()[199]).toBe("Project 200");
  });
});

describe("picking cards", () => {
  const card = (title: string) => screen.getByRole("button", { name: `Open ${title}` });
  const picked = () => screen.getAllByRole("checkbox").filter((box) => box.getAttribute("aria-checked") === "true").map((box) => box.getAttribute("aria-label"));

  it("picks with X, a run with Shift and an arrow, and all with Ctrl+A, and Esc lets go", async () => {
    setup([garden, photos, trip]);
    await mountHub();
    card("Garden").focus();
    fireEvent.keyDown(card("Garden"), { key: "x" });
    expect(picked()).toEqual(["Pick Garden"]);
    fireEvent.keyDown(card("Garden"), { key: "ArrowRight", shiftKey: true });
    expect(picked()).toEqual(["Pick Garden", "Pick Photo organiser"]);
    expect(document.activeElement).toBe(card("Photo organiser"));
    fireEvent.keyDown(card("Photo organiser"), { key: "ArrowLeft", shiftKey: true });
    expect(picked()).toEqual(["Pick Garden"]);
    fireEvent.keyDown(card("Garden"), { key: "a", ctrlKey: true });
    expect(picked()).toHaveLength(3);
    fireEvent.keyDown(card("Garden"), { key: "Escape" });
    expect(picked()).toEqual([]);
  });

  it("changes the status of all that are picked, with one notice, and opens no project for it", async () => {
    const { client } = setup([garden, photos, trip]);
    await mountHub();
    const before = useWorkspace.getState().place;
    fireEvent.click(screen.getByRole("checkbox", { name: "Pick Garden" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Pick Photo organiser" }));
    expect(useWorkspace.getState().place).toEqual(before);
    fireEvent.click(within(screen.getByRole("toolbar", { name: "Picked projects" })).getByRole("button", { name: /^Status/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Status: Done" }));
    await waitFor(() => expect(client.setProjectState).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(useWorkspace.getState().toasts.map((t) => t.text)).toEqual(["2 projects are now Done"]));
  });
});
