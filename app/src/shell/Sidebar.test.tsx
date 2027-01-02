import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { OpenMenuHost } from "./open-menu";
import { usePrefs } from "../features/workspace/prefs";
import type { NoteMeta } from "../lib/vault/types";
import { useBoards } from "../features/boards/store";
import { useDecks } from "../features/slides/store";
import { useWorkspace } from "../features/workspace/store";
import { useSettingsJump } from "../features/workspace/views/settings/jump";
import { derive } from "../features/workspace/store-layout";
import { initialLayout } from "../features/workspace/tabs";
import { useShell } from "../lib/store";
import { Sidebar } from "./Sidebar";
import { choose, click, current, key, noRow, press, row, section, titles, unfold } from "./sidebar/test-tree";
import { forgetTree } from "./sidebar/tree-state";
import { fetchPutOff } from "../lib/later";

// Fetched while the window rests; here at once, so that a press shows what it opens.
beforeAll(fetchPutOff);

function note(path: string, extra: Partial<NoteMeta> = {}): NoteMeta {
  const parts = path.split("/");
  const project = parts[0] === "projects" ? parts[1]! : null;
  const kind = path.endsWith("_project.md") ? "project" : path.includes("/cards/") ? "card" : "page";
  return {
    path,
    id: null,
    title: parts[parts.length - 1]!.replace(/\.md$/, ""),
    kind,
    icon: null,
    cover: null,
    parent: null,
    project,
    tags: [],
    modified: 0,
    created: null,
    updated: null,
    excerpt: "",
    words: 0,
    props: {},
    locked: false,
    ...extra,
  };
}

/** A project of 20 pages ("Page 01" to "Page 20") and two quick notes, a small project, and two loose pages. */
function vault(): NoteMeta[] {
  const big = Array.from({ length: 20 }, (_, i) => note(`projects/big/pages/Page ${String(i + 1).padStart(2, "0")}.md`));
  return [
    note("projects/big/_project.md", { title: "Big project", id: "big" }),
    ...big,
    note("projects/big/cards/quick thought.md"),
    note("projects/big/cards/clipped link.md"),
    note("projects/small/_project.md", { title: "Small project", id: "small" }),
    note("projects/small/pages/Gamma notes.md"),
    note("projects/small/pages/Alpha notes.md"),
    note("library/Loose gamma.md"),
    note("library/Loose beta.md"),
  ];
}

const state = () => useWorkspace.getState();
const sidebar = () => screen.getByRole("navigation", { name: "Sidebar" });

function mount() {
  render(
    <>
      <Sidebar />
      <OpenMenuHost />
    </>,
  );
}

beforeEach(() => {
  localStorage.clear();
  forgetTree();
  usePrefs.setState({ navPinned: null, sidebarSections: null, sidebarOff: null, foldedSections: [], favourites: [], pinnedPages: [], pinnedProjects: [], sidebarShowCards: false, newTabs: false, pageLinksOpen: "here", rightReplaces: true });
  useBoards.setState({ list: [] });
  useDecks.setState({ list: [] });
  useShell.setState({ sidebarOpen: true });
  useWorkspace.setState({ client: null, ready: true, notes: vault(), ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
});
afterEach(cleanup);

/** The pages of the big project that are listed. */
const pages = () => titles("Pages").filter((t) => t?.startsWith("Page "));
/** The small project and its pages. */
const small = () => titles("Pages").filter((t) => t !== "Big project" && !t?.startsWith("Loose"));

describe("pages under a project", () => {
  it("lists the first 15 pages, then offers the rest, and no quick notes", async () => {
    mount();
    await unfold("Big project");
    expect(pages()).toHaveLength(15);
    expect(pages().at(-1)).toBe("Page 15");
    expect(noRow("quick thought")).toBe(true);
    expect(row("Show 5 more of 20")).toBeTruthy();
  });

  it("shows the rest on request, and keeps it shown when the project is closed and opened again", async () => {
    mount();
    await unfold("Big project");
    await click("Show 5 more of 20");
    expect(pages()).toHaveLength(20);
    expect(noRow(/^Show \d+ more/)).toBe(true);
    await press("Big project", "Collapse Big project");
    expect(pages()).toHaveLength(0);
    await unfold("Big project");
    expect(pages()).toHaveLength(20);
  });

  it("lists quick notes under the project when asked to, after its pages", async () => {
    usePrefs.setState({ sidebarShowCards: true });
    mount();
    await unfold("Big project");
    await click(/^Show \d+ more/);
    const listed = titles("Pages");
    expect(listed).toContain("quick thought");
    expect(listed.indexOf("clipped link")).toBeGreaterThan(listed.indexOf("Page 20"));
  });

  it("stands still as a page opens, with its project marked, and shows its row once the person unfolds that", async () => {
    mount();
    act(() => state().openPath("projects/big/pages/Page 03.md"));
    expect(pages()).toHaveLength(0);
    expect(row("Big project").getAttribute("aria-current")).toBe("location");
    await unfold("Big project");
    expect(row("Page 03").getAttribute("aria-current")).toBe("page");
    expect(row("Big project").hasAttribute("aria-current")).toBe(false);
    act(() => state().openPath("projects/big/pages/Page 18.md"));
    expect(pages()).toHaveLength(15);
    expect(row("Big project").getAttribute("aria-current")).toBe("location");
  });
});

describe("pinned pages", () => {
  it("come first in their project, marked, and the page menu pins and unpins them", async () => {
    mount();
    await unfold("Small project");
    expect(small()).toEqual(["Small project", "Alpha notes", "Gamma notes"]);
    await choose("Gamma notes", "Pin to the top");
    expect(usePrefs.getState().pinnedPages).toEqual(["projects/small/pages/Gamma notes.md"]);
    expect(small()).toEqual(["Small project", "Gamma notes", "Alpha notes"]);
    expect(within(section("Pages")).getAllByRole("img", { name: "Pinned" })).toHaveLength(1);
    await choose("Gamma notes", "Unpin from the top");
    expect(usePrefs.getState().pinnedPages).toEqual([]);
    expect(small()).toEqual(["Small project", "Alpha notes", "Gamma notes"]);
  });

  it("come first at the top too, also before the projects", async () => {
    mount();
    expect(titles("Pages")).toEqual(["Big project", "Small project", "Loose beta", "Loose gamma"]);
    await choose("Loose gamma", "Pin to the top");
    expect(titles("Pages")).toEqual(["Loose gamma", "Big project", "Small project", "Loose beta"]);
    await choose("Small project", "Pin to the top");
    expect(titles("Pages")).toEqual(["Small project", "Loose gamma", "Big project", "Loose beta"]);
  });
});

describe("the filter", () => {
  const field = () => screen.getByRole("combobox", { name: "Filter pages" }) as HTMLInputElement;
  const type = (value: string) => act(async () => void fireEvent.change(field(), { target: { value } }));
  const open = async () => {
    mount();
    await key("/");
  };

  it("narrows the tree to the titles that match, with their project opened out", async () => {
    await open();
    await type("gamma");
    expect(titles("Pages")).toEqual(["Small project", "Gamma notes", "Loose gamma"]);
    // Every match, without a cut; and Enter opens the first.
    await type("page 1");
    expect(pages()).toHaveLength(10);
    expect(noRow(/^Show \d+ more/)).toBe(true);
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(state().place.path).toBe("projects/big/pages/Page 10.md");
  });

  it("clears and then closes on Escape, with the whole tree back, and says when nothing matches", async () => {
    await open();
    await type("zzz");
    expect(within(sidebar()).getByText(/No page is called/)).toBeTruthy();
    await act(async () => void fireEvent.keyDown(field(), { key: "Escape" }));
    expect(field().value).toBe("");
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(screen.queryByRole("combobox", { name: "Filter pages" })).toBeNull();
    expect(row("Big project")).toBeTruthy();
  });

  it("finds quick notes the sidebar leaves out, and whiteboards and decks by title", async () => {
    useBoards.setState({ list: [{ path: "projects/small/roadmap.canvas", title: "Roadmap", project: "small", modified: 1 } as never] });
    useDecks.setState({ list: [{ path: "projects/big/pitch.deck", title: "Pitch deck", project: "big", modified: 1, slides: 1 } as never] });
    await open();
    await type("quick");
    expect(titles("Pages")).toEqual(["Big project", "quick thought"]);
    await type("pitch");
    expect(row("Pitch deck")).toBeTruthy();
    expect(noRow("Small project")).toBe(true);
    await type("road");
    expect(row("Roadmap")).toBeTruthy();
  });
});

describe("opening from the sidebar", () => {
  it("takes Ctrl, Shift and Alt clicks as it does everywhere, and the default from Settings for a plain one", async () => {
    mount();
    await unfold("Small project");
    await click("Alpha notes", undefined, { ctrlKey: true });
    expect(state().layout.panes[0]!.tabs.map((t) => t.place.path ?? t.place.view)).toEqual(["home", "projects/small/pages/Alpha notes.md"]);
    await click("Alpha notes", undefined, { ctrlKey: true, altKey: true });
    expect(state().layout.panes).toHaveLength(2);
    // The default a person set applies to a plain click: back on the left,
    // a page goes to the right and takes the place of the one there.
    act(() => state().focusPane(state().layout.panes[0]!.id));
    usePrefs.setState({ pageLinksOpen: "right" });
    await click("Gamma notes");
    expect(state().layout.panes).toHaveLength(2);
    expect(state().layout.panes[1]!.tabs.map((t) => t.place.path)).toEqual(["projects/small/pages/Gamma notes.md"]);
  });

  it("begins a row's menu with the ways to open it, the rarer ones one step away", async () => {
    mount();
    await press("Loose beta", "More for Loose beta");
    const labels = () => [...document.querySelectorAll('[role="menuitem"]')].map((el) => el.querySelector("span.flex-1")?.textContent);
    expect(labels().slice(0, 4)).toEqual(["Open", "Open beside", "Open in", "Always open in"]);
    expect(labels()).toEqual(expect.arrayContaining(["Copy link", "Rename", "Move to Trash"]));
    fireEvent.click(screen.getByRole("menuitem", { name: "Open in" }));
    expect(within(screen.getByRole("menu", { name: "Open in" })).getAllByRole("menuitem").map((el) => el.querySelector("span.flex-1")?.textContent)).toEqual(["Center peek", "To the right", "New tab", "Side stack"]);
  });

  it("offers a new deck in a project's menu", async () => {
    mount();
    await choose("Small project", "Add a deck");
    expect(state().place).toEqual({ view: "slides" });
    expect(useDecks.getState().creating).toBe(true);
    expect(useDecks.getState().draftProject).toBe("small");
  });
});

describe("a section's header", () => {
  const word = (id: string) => section(id).querySelector(".side-head-name")!;
  const arrow = (id: string) => section(id).querySelector(".side-fold")!;

  it("opens its page by its name, and folds by its arrow or the keys", async () => {
    mount();
    fireEvent.click(word("Pages"));
    expect(state().place).toEqual({ view: "library" });
    expect(usePrefs.getState().foldedSections).toEqual([]);
    expect(within(section("Pages")).getAllByRole("treeitem")[0]!.getAttribute("aria-current")).toBe("page");
    act(() => state().openPath("library/Loose beta.md"));
    fireEvent.click(arrow("Pages"));
    expect(usePrefs.getState().foldedSections).toEqual(["Pages"]);
    expect(titles("Pages")).toEqual([]);
    expect(current()).toBe("Pages");
    expect(state().place.path).toBe("library/Loose beta.md");
    await key("Enter");
    expect(state().place).toEqual({ view: "library" });
    expect(usePrefs.getState().foldedSections).toEqual(["Pages"]);
    await key("ArrowRight");
    expect(usePrefs.getState().foldedSections).toEqual([]);
    await key("ArrowLeft");
    expect(usePrefs.getState().foldedSections).toEqual(["Pages"]);
  });

  it("folds by its name where it has no page of its own", () => {
    usePrefs.setState({ favourites: ["library/Loose beta.md"] });
    mount();
    fireEvent.click(word("Favourites"));
    expect(usePrefs.getState().foldedSections).toEqual(["Favourites"]);
  });

  it("opens all pages in a tab with Ctrl, and beside with Ctrl+Alt", () => {
    mount();
    fireEvent.click(word("Pages"), { ctrlKey: true });
    expect(state().layout.panes[0]!.tabs.map((t) => t.place.view)).toEqual(["home", "library"]);
    fireEvent.click(word("Pages"), { ctrlKey: true, altKey: true });
    expect(state().layout.panes).toHaveLength(2);
  });
});

describe("the dot on a paused or finished project's row", () => {
  it("shows a quiet dot named for the status on a paused or done project, beside its pin, and none on an active one", () => {
    usePrefs.setState({ pinnedProjects: ["small"] });
    useWorkspace.setState({
      notes: [
        note("projects/big/_project.md", { title: "Big project", id: "big" }),
        note("projects/small/_project.md", { title: "Small project", id: "small", props: { status: "Paused" } }),
        note("projects/done/_project.md", { title: "Finished one", id: "done", props: { status: "done" } }),
        note("projects/odd/_project.md", { title: "Odd one", id: "odd", props: { status: "someday" } }),
      ],
    });
    mount();
    const marks = (title: string) => within(row(title)).queryAllByRole("img").map((el) => el.getAttribute("aria-label"));
    expect(marks("Small project").sort()).toEqual(["Paused", "Pinned"]);
    expect(marks("Finished one")).toEqual(["Done"]);
    expect([...marks("Big project"), ...marks("Odd one")]).toEqual([]);
  });
});

/** The views listed at the top. */
const views = () => within(sidebar()).getByRole("group", { name: "Views" });
const names = () => [...views().querySelectorAll(".side-view-name")].map((el) => el.textContent);
const view = (name: string) => within(views()).getByRole("button", { name });

describe("the views list", () => {
  it("shows Home and the pinned views, whatever is open, and All views says when something waits elsewhere", () => {
    usePrefs.setState({ navPinned: ["tasks"] });
    useWorkspace.setState({ notes: [...vault(), note("inbox/idea.md")] });
    mount();
    const all = () => screen.getByRole("button", { name: "All views" });
    // The Inbox is not pinned, and has one to sort.
    expect(names()).toEqual(["Home", "Tasks"]);
    expect(all().getAttribute("aria-description")).toBe("Inbox: 1 waiting");
    expect(all().querySelector(".ui-icon-badge")).toBeTruthy();
    act(() => state().go({ view: "journal" }));
    act(() => state().go({ view: "boards" }));
    expect(names()).toEqual(["Home", "Tasks"]);
    act(() => usePrefs.setState({ navPinned: ["tasks", "inbox"] }));
    expect(view("Inbox").textContent).toContain("1");
    expect(all().getAttribute("aria-description")).toBeNull();
    expect(all().querySelector(".ui-icon-badge")).toBeNull();
  });

  it("opens a view the way a click says", () => {
    mount();
    fireEvent.click(view("Tasks"), { ctrlKey: true });
    expect(state().layout.panes[0]!.tabs.map((t) => t.place.view)).toEqual(["home", "tasks"]);
    fireEvent.click(view("Calendar"), { ctrlKey: true, altKey: true });
    expect(state().layout.panes).toHaveLength(2);
    expect(state().place.view).toBe("calendar");
    fireEvent(view("Inbox"), new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }));
    expect(state().layout.panes.flatMap((p) => p.tabs.map((t) => t.place.view))).toContain("inbox");
  });

  it("shows a menu on right-click: the ways to open it, and unpin and move", () => {
    mount();
    fireEvent.contextMenu(view("Journal"), { clientX: 20, clientY: 20 });
    const menu = screen.getByRole("menu", { name: "Journal options" });
    const labels = within(menu).getAllByRole("menuitem").map((el) => el.querySelector("span.flex-1")?.textContent);
    expect(labels).toEqual(["Open", "Open beside", "Open in new tab", "Unpin from the sidebar", "Move up", "Move down"]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: /^Move up/ }));
    expect(usePrefs.getState().navPinned).toEqual(["journal", "inbox", "tasks", "calendar", "slides"]);
    fireEvent.contextMenu(view("Journal"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Unpin from the sidebar" }));
    expect(names()).toEqual(["Home", "Inbox", "Tasks", "Calendar", "Slides"]);
  });

  it("is one stop for Tab: the arrows go through it and on into the tree, and back", async () => {
    usePrefs.setState({ navPinned: ["inbox", "journal", "tasks", "calendar"] });
    mount();
    expect([...views().querySelectorAll("button")].filter((b) => b.tabIndex === 0)).toHaveLength(1);
    act(() => view("Tasks").focus());
    fireEvent.keyDown(view("Tasks"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(view("Calendar"));
    fireEvent.keyDown(view("Calendar"), { key: "ArrowUp", altKey: true });
    expect(usePrefs.getState().navPinned).toEqual(["inbox", "journal", "calendar", "tasks"]);
    expect(document.activeElement).toBe(view("Calendar"));
    fireEvent.keyDown(view("Calendar"), { key: "End" });
    await act(async () => void fireEvent.keyDown(view("Tasks"), { key: "ArrowDown" }));
    expect(document.activeElement).toBe(screen.getByRole("tree"));
    expect(current()).toBe("Big project");
    await key("ArrowUp");
    expect(document.activeElement).toBe(view("Tasks"));
  });
});

describe("All views", () => {
  const open = () => fireEvent.click(within(sidebar()).getByRole("button", { name: "All views" }));
  const field = () => screen.getByRole("combobox", { name: "Find a view" });
  const listed = () => within(screen.getByRole("dialog", { name: "All views" })).getAllByRole("row").map((el) => el.querySelector(".ui-row-title")?.textContent);

  it("lists every view by group with the field to find one, and the Trash last", () => {
    mount();
    open();
    expect(document.activeElement).toBe(field());
    expect(within(screen.getByRole("dialog")).getAllByRole("rowgroup").slice(0, 4).map((g) => g.getAttribute("aria-label"))).toEqual(["Capture", "Think", "Organise", "Tools"]);
    expect(listed()).toEqual(expect.arrayContaining(["Inbox", "Whiteboards", "Slides", "All notes"]));
    expect(listed().at(-1)).toBe("Trash");
    // The pages stayed where they were.
    expect(names()).toEqual(["Home", "Inbox", "Journal", "Tasks", "Calendar", "Slides"]);
  });

  it("finds a view by name, and Enter opens the first one found", () => {
    mount();
    open();
    fireEvent.change(field(), { target: { value: "zzz" } });
    expect(screen.getByText(/No view is called/)).toBeTruthy();
    fireEvent.change(field(), { target: { value: "ta" } });
    expect(listed()).toEqual(["Tags", "Tasks"]);
    fireEvent.change(field(), { target: { value: "trash" } });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(state().place.view).toBe("trash");
    expect(screen.queryByRole("dialog", { name: "All views" })).toBeNull();
  });

  it("pins and unpins a view, at once and for good", () => {
    mount();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Pin Whiteboards to the sidebar" }));
    expect(names()).toEqual(["Home", "Inbox", "Journal", "Tasks", "Calendar", "Slides", "Whiteboards"]);
    expect(JSON.parse(localStorage.getItem("kasten.prefs")!).navPinned).toContain("boards");
    fireEvent.click(screen.getByRole("button", { name: "Unpin Journal from the sidebar" }));
    expect(names()).toEqual(["Home", "Inbox", "Tasks", "Calendar", "Slides", "Whiteboards"]);
  });
});

describe("a section's menu", () => {
  const sections = () => within(screen.getByRole("tree")).getAllByRole("group").map((g) => g.dataset.section);
  const pick = async (name: string, item: string) => {
    await press(name, `More for ${name}`);
    await act(async () => void fireEvent.click(screen.getByRole("menuitem", { name: new RegExp(`^${item}`) })));
  };

  it("moves the section and hides it, and leads to Settings, which brings it back", async () => {
    usePrefs.setState({ favourites: ["library/Loose beta.md"] });
    mount();
    expect(sections()).toEqual(["Favourites", "Pages"]);
    await pick("Pages", "Move up");
    expect(sections()).toEqual(["Pages", "Favourites"]);
    fireEvent.contextMenu(row("Favourites"), { clientX: 20, clientY: 20 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Hide this section" }));
    expect(sections()).toEqual(["Pages"]);
    await pick("Pages", "Arrange the sidebar");
    expect(useSettingsJump.getState()).toMatchObject({ open: true, target: "sidebar.views" });
  });

  it("filters the pages, makes one, and leads to the view of all projects", async () => {
    mount();
    await pick("Pages", "Filter pages");
    expect(screen.getByRole("combobox", { name: "Filter pages" })).toBeTruthy();
    await pick("Pages", "All projects");
    expect(state().place).toEqual({ view: "projects" });
    await press("Pages", "More for Pages");
    expect(screen.queryByRole("menuitem", { name: /New project/ })).toBeNull();
    fireEvent.click(screen.getByRole("menuitem", { name: /^New page/ }));
    expect(state().place.view).toBe("page");
  });

  it("moves with Alt and the arrows, as a view does", async () => {
    usePrefs.setState({ favourites: ["library/Loose beta.md"] });
    mount();
    fireEvent.click(row("Pages").querySelector(".side-fold")!);
    await key("ArrowUp", { altKey: true });
    expect(sections()).toEqual(["Pages", "Favourites"]);
  });
});

describe("a row", () => {
  it("has its arrow, icon and marks in sight, and one button more, whatever it is", async () => {
    usePrefs.setState({ pinnedProjects: ["small"] });
    mount();
    const buttons = (title: string) => within(row(title)).getAllByRole("button").map((el) => el.getAttribute("aria-label"));
    expect(buttons("Small project")).toEqual(["Expand Small project", "More for Small project"]);
    expect(buttons("Loose beta")).toEqual(["More for Loose beta"]);
    // Picking has its box in the icon's place, once something is picked.
    await choose("Loose beta", /^Select/);
    expect(document.querySelector(".side-tree")!.hasAttribute("data-picking")).toBe(true);
    expect(within(row("Loose beta")).getByRole("checkbox").getAttribute("aria-checked")).toBe("true");
  });
});
