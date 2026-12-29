import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useBoards } from "../../boards/store";
import { draftSpec } from "../../workspace/drafts";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { derive } from "../../workspace/store-layout";
import { initialLayout } from "../../workspace/tabs";
import { openProjectHere, openProjectJournalHere } from "../panel/open";
import { currentProject, overviewPlace } from "./open";
import { readOverview } from "./overview";
import { ProjectOverview } from "./ProjectOverview";

const PROJECT = "projects/trip/_project.md";
const SEED = {
  [PROJECT]: "---\ntitle: Trip\ntype: project\n---\nA trip.\n",
  "projects/trip/pages/plan.md": "---\ntitle: Plan\ntags: [paper]\n---\nRoute and dates.\n",
  "projects/trip/cards/idea.md": "---\ntitle: Idea\ntype: card\ntags: [capture]\n---\nA thought.\n",
  "inbox/loose.md": "---\ntitle: Loose\ntype: card\ntags: [capture]\n---\nCaught on the way.\n",
  "projects/trip/boards/map.canvas": JSON.stringify({ nodes: [], edges: [], "x-kasten": { title: "Route map" } }),
};

let vault: MemoryVault;
const state = () => useWorkspace.getState();
const tab = (name: string | RegExp) => screen.getByRole("tab", { name });
const projectText = async () => (await vault.read(PROJECT)).text;

async function open() {
  render(<ProjectOverview path={PROJECT} />);
  await screen.findByRole("tablist", { name: "Views of Trip" });
}

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault(SEED);
  useWorkspace.setState({ ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  await state().connect({ client: vault });
  await useBoards.getState().load();
});
afterEach(cleanup);

describe("the project overview", () => {
  it("lists the project's pages, cards and whiteboards on the Pages tab, not its own page or other projects", async () => {
    await open();
    expect(tab("Pages").getAttribute("aria-selected")).toBe("true");
    const panel = screen.getByRole("tabpanel");
    for (const title of ["Plan", "Idea", "Route map"]) expect(within(panel).getByRole("button", { name: new RegExp(title) })).toBeTruthy();
    expect(within(panel).queryByRole("button", { name: /Loose/ })).toBeNull();
    expect(within(panel).queryByRole("button", { name: /^Trip/ })).toBeNull();
    expect(panel.textContent).toContain("3 things");
    // One capture is filed in the project and one waits in the inbox.
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Overview", "Tasks", "Board", "Timeline", "Pages", "Journal", "Captures2"]);
  });

  it("shows the project's status and health in its header and changes them from a menu, through the core", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Project status: Active" }));
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Status: Paused" }));
    await screen.findByRole("button", { name: "Project status: Paused" });
    expect(await projectText()).toContain("status: Paused");
    fireEvent.click(screen.getByRole("button", { name: "Project status: Paused" }));
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Health: Blocked" }));
    await screen.findByRole("button", { name: "Project status: Paused, Blocked" });
    expect(screen.getByText("Blocked")).toBeTruthy();
    expect(await projectText()).toContain("health: Blocked");
  });

  it("narrows the Pages tab by type and by what is typed", async () => {
    await open();
    const panel = screen.getByRole("tabpanel");
    fireEvent.click(within(panel).getByRole("button", { name: "Cards" }));
    expect(within(panel).queryByRole("button", { name: /Plan/ })).toBeNull();
    expect(within(panel).getByRole("button", { name: /Idea/ })).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: "All" }));
    fireEvent.change(within(panel).getByRole("searchbox", { name: "Find in this project" }), { target: { value: "route tag:paper" } });
    await waitFor(() => expect(within(panel).queryByRole("button", { name: /Idea/ })).toBeNull());
    expect(within(panel).getByRole("button", { name: /Plan/ })).toBeTruthy();
    expect(panel.textContent).toContain("1 of 3");
  });

  it("opens a page from the list with the pane's rules", async () => {
    await open();
    fireEvent.click(within(screen.getByRole("tabpanel")).getByRole("button", { name: /Idea/ }), { ctrlKey: true });
    expect(state().place.path).toBe("projects/trip/cards/idea.md");
  });

  it("shows captures, and files one that has no project here", async () => {
    await open();
    fireEvent.click(tab(/^Captures/));
    await waitFor(() => expect(tab(/^Captures/).getAttribute("aria-selected")).toBe("true"));
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByRole("region", { name: "In this project" }).textContent).toContain("Idea");
    const unfiled = within(panel).getByRole("region", { name: "Not filed yet" });
    expect(unfiled.textContent).toContain("Loose");
    fireEvent.click(within(unfiled).getByRole("button", { name: "File Loose in Trip" }));
    await waitFor(() => expect(state().notes.find((n) => n.title === "Loose")?.project).toBe("trip"));
    expect(state().notes.find((n) => n.title === "Loose")!.path.startsWith("projects/trip/")).toBe(true);
    await waitFor(() => expect(screen.queryByRole("region", { name: "Not filed yet" })).toBeNull());
  });

  it("says what captures are until there are some", async () => {
    vault = new MemoryVault({ [PROJECT]: SEED[PROJECT] });
    await state().connect({ client: vault });
    await open();
    // Without captures there is no tab for them; it is asked for from "Add view".
    expect(screen.queryByRole("tab", { name: /^Captures/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add view" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Captures" }));
    await screen.findByRole("tab", { name: "Captures" });
    expect(screen.getByRole("tabpanel").textContent).toContain("No captures yet");
  });

  it("keeps the tab it was on, per project", async () => {
    await open();
    fireEvent.click(tab("Tasks"));
    await waitFor(() => expect(tab("Tasks").getAttribute("aria-selected")).toBe("true"));
    cleanup();
    await open();
    expect(tab("Tasks").getAttribute("aria-selected")).toBe("true");
  });

  it("says when the project is not there", async () => {
    render(<ProjectOverview path="projects/gone/_project.md" />);
    expect(await screen.findByText(/could not be found/)).toBeTruthy();
  });
});

describe("the row of tabs", () => {
  it("goes to the project's own page from Overview", async () => {
    await open();
    fireEvent.click(tab("Overview"));
    await waitFor(() => expect(state().place).toMatchObject({ view: "page", path: PROJECT }));
  });

  it("makes a new thing in the project from New", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "New in this project" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "New page" }));
    expect(draftSpec(state().place.path)?.project).toBe("trip");
  });
});

describe("views that were added", () => {
  const views = async () => readOverview((await vault.read(PROJECT)).meta.props).tables;
  const add = async (kind: string) => {
    fireEvent.click(screen.getByRole("button", { name: "Add view" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: kind }));
  };
  // The bar's one menu has what is done with the view as a whole.
  const choose = async (view: string, item: string) => {
    await waitFor(() => expect(tab(view).getAttribute("aria-selected")).toBe("true"));
    fireEvent.click(await waitFor(() => within(document.querySelector<HTMLElement>(".kasten-project-view-bar")!).getByRole("button", { name: "More" })));
    fireEvent.click(await screen.findByRole("menuitem", { name: item }));
  };

  it("are made in one step and kept in the project page's overview property", async () => {
    await open();
    await add("Table");
    await screen.findByRole("tab", { name: "Table" });
    await waitFor(() => expect(tab("Table").getAttribute("aria-selected")).toBe("true"));
    await waitFor(async () => expect(await views()).toHaveLength(1));
    expect((await views())[0]).toMatchObject({ name: "Table", type: "table", scope: "project" });
    // Only the property changed: the rest of the page is as it was.
    expect(await projectText()).toContain("A trip.");
  });

  it("are still there when the overview is opened again, and after the window's own memory is gone", async () => {
    await open();
    await add("Gallery");
    await waitFor(async () => expect(await views()).toHaveLength(1));
    cleanup();
    localStorage.clear();
    await open();
    expect(await screen.findByRole("tab", { name: "Gallery" })).toBeTruthy();
  });

  it("keep an order by hand", async () => {
    // Pages are told apart by their ids there.
    const files = Object.entries(SEED).map(([path, text], i) => [path, text.startsWith("---\n") && !text.includes("\nid:") ? text.replace("---\n", `---\nid: n-${i}\n`) : text]);
    vault = new MemoryVault(Object.fromEntries(files));
    await state().connect({ client: vault });
    await open();
    await add("List");
    const list = await screen.findByRole("grid");
    const shown = () => within(list).getAllByRole("checkbox").map((box) => box.getAttribute("aria-label")!.slice("Pick ".length));
    await waitFor(() => expect(shown().length).toBeGreaterThan(1));
    const [first, second] = shown();
    list.focus();
    fireEvent.keyDown(list, { key: "Home" });
    fireEvent.keyDown(list, { key: "ArrowDown", altKey: true });
    await waitFor(() => expect(shown().slice(0, 2)).toEqual([second, first]));
    await waitFor(async () => expect((await views())[0]!.order).toHaveLength(shown().length));
  });

  it("take a filter from the bar and save it", async () => {
    await open();
    await add("Table");
    await screen.findByRole("tab", { name: "Table" });
    const panel = screen.getByRole("tabpanel");
    fireEvent.click(await within(panel).findByRole("button", { name: "Filter" }));
    fireEvent.click(screen.getByRole("button", { name: /^Property:/ }));
    fireEvent.click(within(screen.getByRole("listbox", { name: "Property" })).getByRole("option", { name: "Tags" }));
    fireEvent.click(screen.getByRole("button", { name: /^Condition:/ }));
    fireEvent.click(within(screen.getByRole("listbox", { name: "Condition" })).getByRole("option", { name: "contains" }));
    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "paper" } });
    fireEvent.click(screen.getByRole("button", { name: "Add filter" }));
    await waitFor(async () => expect(await projectText()).toContain("paper"));
    expect((await views())[0]!.filter).toEqual([{ key: "tags", op: "contains", value: "paper" }]);
    expect(within(panel).getByText("Tags contains paper")).toBeTruthy();
  });

  it("can be renamed and duplicated, and deleted with an Undo", async () => {
    await open();
    await add("Table");
    await choose("Table", "Rename");
    const field = screen.getByLabelText("View name");
    fireEvent.change(field, { target: { value: "Reading" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await screen.findByRole("tab", { name: "Reading" });
    await waitFor(() => expect(tab("Reading").getAttribute("aria-selected")).toBe("true"));
    await choose("Reading", "Duplicate");
    await screen.findByRole("tab", { name: "Reading copy" });
    await waitFor(async () => expect((await views()).map((t) => t.name)).toEqual(["Reading", "Reading copy"]));
    await choose("Reading copy", "Delete");
    await waitFor(() => expect(screen.queryByRole("tab", { name: "Reading copy" })).toBeNull());
    const toast = state().toasts.at(-1)!;
    expect(toast.text).toContain("Deleted the view");
    await act(async () => toast.action!.run());
    await screen.findByRole("tab", { name: "Reading copy" });
    await waitFor(async () => expect((await views()).map((t) => t.name)).toEqual(["Reading", "Reading copy"]));
  });

  it("leave the page without the property when the last one goes", async () => {
    await open();
    await add("Table");
    await choose("Table", "Delete");
    await waitFor(async () => expect(await projectText()).not.toContain("overview"));
  });
});

describe("opening the overview", () => {
  it("is a place of its own for a project's page", () => {
    expect(overviewPlace(PROJECT)).toEqual({ view: "overview", path: PROJECT });
  });

  it("finds the project of where the person is: a page of it, its page or its overview", () => {
    const notes = state().notes;
    expect(currentProject({ view: "page", path: "projects/trip/pages/plan.md" }, notes)?.path).toBe(PROJECT);
    expect(currentProject({ view: "page", path: PROJECT }, notes)?.path).toBe(PROJECT);
    expect(currentProject(overviewPlace(PROJECT), notes)?.path).toBe(PROJECT);
    // A day of its journal, also one nobody wrote in.
    for (const path of ["projects/trip/journal", "projects/trip/journal/2026/2026-09-24.md"]) expect(currentProject({ view: "journal", path }, notes)?.path).toBe(PROJECT);
    expect(currentProject({ view: "journal" }, notes)).toBeUndefined();
    expect(currentProject({ view: "page", path: "inbox/loose.md" }, notes)).toBeUndefined();
    expect(currentProject({ view: "inbox" }, notes)).toBeUndefined();
  });

  it("is what the palette command opens from a page of a project, and a hint elsewhere", () => {
    state().go({ view: "page", path: "projects/trip/pages/plan.md" });
    openProjectHere("full");
    expect(state().place).toEqual({ view: "overview", path: PROJECT });
    openProjectJournalHere();
    expect(state().place).toEqual({ view: "journal", path: "projects/trip/journal" });
    state().go({ view: "page", path: "inbox/loose.md" });
    openProjectHere("full");
    openProjectJournalHere();
    expect(state().place.view).toBe("page");
    expect(state().toasts.at(-1)?.text).toContain("Open a page of a project first");
  });
});
