// The overview beside a page and over a view: its tab is there on a project's
// pages alone and stays chosen, the side peek and the setting open it, and its
// sections change the project from where they are read.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useShell } from "../../../lib/store";
import { useTaskRows } from "../../dashboard/task-rows";
import { useDiagrams } from "../../diagrams/store";
import { usePanel } from "../../panel/panel-store";
import { openWithPanel } from "../../panel/test-page";
import { NotePage } from "../../workspace/page/NotePage";
import { undoLast } from "../../workspace/undo";
import { usePrefs } from "../../workspace/prefs";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { openProject, openProjectHere, openProjectIn } from "./open";
import { useProjectSide } from "./side";
import ProjectSide from "./ProjectSide";
import { useTreeOpen } from "./tree-state";

const PROJECT = "projects/trip/_project.md";
const PLAN = "projects/trip/pages/plan.md";
const ROUTE = "projects/trip/pages/route.md";
const LOOSE = "library/loose.md";
const SEED = {
  [PROJECT]: "---\nid: 01TRIP\ntitle: Trip\ntype: project\ncustom: kept\n---\nA trip.\n",
  [PLAN]: "---\nid: 01PLAN\ntitle: Plan\n---\nThe harbour first.\n\n- [ ] Buy a map\n- [x] Passport\n",
  [ROUTE]: "---\nid: 01ROUTE\ntitle: Route\nparent: 01PLAN\n---\nBy train.\n",
  [LOOSE]: "---\ntitle: Loose\n---\nElsewhere.\n",
};

let vault: MemoryVault;
const state = () => useWorkspace.getState();
const tabNames = () => within(screen.getByRole("tablist", { name: "Panel" })).getAllByRole("tab").map((t) => t.textContent);
const picked = () => within(screen.getByRole("tablist", { name: "Panel" })).getByRole("tab", { selected: true }).textContent;
const text = async (path: string) => (await vault.read(path)).text;
const section = (name: string) => screen.findByRole("region", { name }, { timeout: 20_000 });
const project = () => state().notes.find((n) => n.path === PROJECT)!;

beforeEach(() => {
  localStorage.clear();
  vault = new MemoryVault(SEED);
  useTaskRows.setState({ rows: null });
  useDiagrams.setState({ list: [], loaded: false });
  useTreeOpen.setState({ open: new Set() });
  useProjectSide.setState({ path: null });
  usePrefs.getState().set({ projectOverview: "panel" });
});
afterEach(cleanup);

describe("the Project tab of the panel", () => {
  it("is there on a page of a project, and stays from page to page", async () => {
    await openWithPanel(vault, PLAN, "project");
    expect(tabNames()).toEqual(["Project", "Details", "History", "Comments"]);
    for (const name of ["Status", "Progress", "Pinned pages", "Page tree", "Quick add"]) expect(await section(name)).toBeTruthy();
    cleanup();
    act(() => state().openPath(ROUTE));
    render(<NotePage client={vault} path={ROUTE} />);
    await screen.findByTestId("page-editor", {}, { timeout: 20_000 });
    expect(picked()).toBe("Project");
  });

  it("is not there on a page outside projects, which shows its details and forgets nothing", async () => {
    await openWithPanel(vault, LOOSE, "project");
    expect(tabNames()).toEqual(["Details", "History", "Comments"]);
    expect(picked()).toBe("Details");
    expect(usePanel.getState().tab).toBe("project");
  });

  it("reads nothing for the project while another tab is shown", async () => {
    let asked = 0;
    const tasks = vault.tasks.bind(vault);
    vault.tasks = () => (asked++, tasks());
    await openWithPanel(vault, PLAN, "details");
    expect(screen.queryByRole("region", { name: "Progress" })).toBeNull();
    expect(asked).toBe(0);
  });

  it("counts the tasks, marks the open page in the tree, and goes through it by the keys", async () => {
    await openWithPanel(vault, ROUTE, "project");
    const progress = await section("Progress");
    await waitFor(() => expect(within(progress).getByRole("list", { name: "Tasks" }).textContent).toBe("1 done1 left0 overdue0 due this week"));
    const tree = within(await section("Page tree")).getByRole("tree");
    // The page it is inside of is marked, and stays closed until the person opens it.
    const plan = await within(tree).findByRole("treeitem", { name: "Plan" });
    expect(plan.getAttribute("aria-current")).toBe("location");
    expect(within(tree).queryByRole("treeitem", { name: "Route" })).toBeNull();
    act(() => tree.focus());
    fireEvent.keyDown(tree, { key: "Home" });
    fireEvent.keyDown(tree, { key: "ArrowRight" });
    expect(within(tree).getByRole("treeitem", { name: "Route" }).getAttribute("aria-current")).toBe("page");
    expect(plan.hasAttribute("aria-current")).toBe(false);
    fireEvent.keyDown(tree, { key: "ArrowLeft" });
    expect(within(tree).queryByRole("treeitem", { name: "Route" })).toBeNull();
    expect(within(tree).getByRole("treeitem", { name: "Plan" }).getAttribute("aria-expanded")).toBe("false");
    fireEvent.keyDown(tree, { key: "Enter" });
    expect(state().place).toEqual({ view: "page", path: PLAN });
  });

  it("pins the open page and lets go of it, each one change that can be undone, the rest of the file as it was", async () => {
    await openWithPanel(vault, PLAN, "project");
    const before = await text(PROJECT);
    fireEvent.click(within(await section("Pinned pages")).getByRole("button", { name: "Pin Plan" }));
    const list = await within(await section("Pinned pages")).findByRole("grid", { name: "Pinned pages" });
    expect(within(list).getByText("Plan")).toBeTruthy();
    expect(await text(PROJECT)).toContain("01PLAN");
    expect(await text(PROJECT)).toContain("custom: kept");
    await act(() => undoLast());
    await waitFor(() => expect(within(screen.getByRole("region", { name: "Pinned pages" })).queryByRole("grid")).toBeNull());
    expect((await text(PROJECT)).replace(/^updated:.*\n/m, "")).toBe(before.replace(/^updated:.*\n/m, ""));
  });

  it("keeps its own choice of sections, and leaves the page's alone", async () => {
    await openWithPanel(vault, PLAN, "project");
    await section("Status");
    fireEvent.click(screen.getByRole("button", { name: "Customize project overview" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Status" }));
    await waitFor(() => expect(project().props.panel_sections).toEqual(["progress", "pinned", "tree", "add"]));
    expect(project().props.home).toBeUndefined();
    expect(screen.queryByRole("region", { name: "Status" })).toBeNull();
  });

  it("adds a task without leaving the page", async () => {
    await openWithPanel(vault, PLAN, "project");
    const add = await section("Quick add");
    fireEvent.click(within(add).getByRole("button", { name: "New task in this project" }));
    const field = within(add).getByRole("textbox", { name: "New task in this project" });
    fireEvent.change(field, { target: { value: "Book the train" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(state().notes.find((n) => n.title === "Book the train")).toMatchObject({ project: "trip", tags: ["task"] }));
    expect(state().place.path).toBe(PLAN);
  });
});

describe("opening a project's overview", () => {
  const front = async (path: string) => {
    useWorkspace.setState({ place: { view: "home" }, back: [], forward: [], toasts: [] });
    useShell.setState({ panels: [] });
    usePanel.setState({ tab: "details", tabs: {}, widths: {} });
    await state().connect({ client: vault });
    state().openPath(path);
  };

  it("goes where the setting says", async () => {
    await front(PLAN);
    openProjectHere();
    const pane = state().layout.focus;
    expect(state().place.path).toBe(PLAN);
    expect(useShell.getState().panels).toEqual([pane]);
    expect(usePanel.getState().tabs[pane]).toBe("project");
    usePrefs.getState().set({ projectOverview: "side" });
    openProject(project());
    expect(useProjectSide.getState().path).toBe(PROJECT);
    usePrefs.getState().set({ projectOverview: "full" });
    openProject(project());
    expect(state().place).toEqual({ view: "overview", path: PROJECT });
    expect(useProjectSide.getState().path).toBeNull();
    usePrefs.getState().set({ projectOverview: "page" });
    openProject(project());
    expect(state().place).toEqual({ view: "page", path: PROJECT });
  });

  it("goes to the project's page for the panel from elsewhere, and says what is missing outside projects", async () => {
    await front(LOOSE);
    openProjectHere("panel");
    expect(state().place.path).toBe(LOOSE);
    expect(state().toasts.at(-1)?.text).toBe("Open a page of a project first.");
    openProjectIn(project(), "panel");
    expect(state().place).toEqual({ view: "page", path: PROJECT });
  });

  it("shows the same sections in a side peek, with ways to the other places, and closes with Escape", async () => {
    await front(LOOSE);
    render(<ProjectSide />);
    act(() => openProjectIn(project(), "side"));
    const side = await screen.findByRole("dialog", { name: "Overview of Trip" });
    for (const name of ["Status", "Progress", "Pinned pages", "Page tree", "Quick add"]) expect(await within(side).findByRole("region", { name }, { timeout: 20_000 })).toBeTruthy();
    // Links open in the main view and leave it open; Back works as always.
    fireEvent.click(within(side).getByRole("treeitem", { name: "Plan" }));
    expect(state().place.path).toBe(PLAN);
    expect(state().back.at(-1)?.path).toBe(LOOSE);
    expect(screen.getByRole("dialog", { name: "Overview of Trip" })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Overview of Trip" })).toBeNull();
    act(() => openProjectIn(project(), "side"));
    fireEvent.click(await screen.findByRole("button", { name: "Open in the panel" }));
    expect(useProjectSide.getState().path).toBeNull();
    expect(usePanel.getState().tabs[state().layout.focus]).toBe("project");
    act(() => openProjectIn(project(), "side"));
    fireEvent.click(await screen.findByRole("button", { name: "Open full size" }));
    expect(state().place).toEqual({ view: "overview", path: PROJECT });
  });

  it("offers to show it on a project's page that hides it", async () => {
    await vault.updateProps(PROJECT, { home: false });
    await front(PLAN);
    openProjectIn(project(), "page");
    const toast = state().toasts.at(-1)!;
    expect(toast.text).toContain("does not show its overview");
    toast.action!.run();
    await waitFor(() => expect(project().props.home).toBeUndefined());
  });

  it("finds what is in the project, by name and by text, and says who changed what", async () => {
    await vault.updateProps(PROJECT, { panel_sections: ["find", "activity", "diagrams", "upcoming"] });
    await front(LOOSE);
    render(<ProjectSide />);
    act(() => openProjectIn(project(), "side"));
    const find = await section("Find in this project");
    const field = within(find).getByRole("combobox", { name: "Find in this project" });
    fireEvent.change(field, { target: { value: "harbour" } });
    expect(await within(find).findByRole("option", { name: /Plan.*harbour/ })).toBeTruthy();
    fireEvent.keyDown(field, { key: "ArrowDown" });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(state().place.path).toBe(PLAN);
    for (const name of ["Changed in the last 7 days", "Diagrams", "Upcoming dates"]) expect(await section(name)).toBeTruthy();
  });
});
