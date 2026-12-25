import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadNotePage } from "../features/workspace/page/LazyNotePage";

import { MemoryVault } from "../features/workspace/preview/memory-vault";
import { loadCommands } from "../features/workspace/shortcuts";
import { flushOpenPage } from "../features/workspace/page/use-note-session";
import { usePrefs } from "../features/workspace/prefs";
import { derive } from "../features/workspace/store-layout";
import { useWorkspace } from "../features/workspace/store";
import { initialLayout } from "../features/workspace/tabs";
import { useShell } from "../lib/store";
import { AppShell } from "./AppShell";
import { choose, click, noRow, row, titles, unfold } from "./sidebar/test-tree";
import { forgetTree } from "./sidebar/tree-state";
import { availableNav, defaultPinned, findNav } from "./nav";
import { fetchPutOff } from "../lib/later";

// Fetched while the window rests; here at once, so that a press shows what it opens.
beforeAll(fetchPutOff);

const SEED = {
  "library/welcome.md": "---\nid: 01K5Y2WE1C0MEPAGE000000001\ntitle: Welcome\nicon: 👋\n---\nHello [[Roadmap]].\n",
  "library/child.md": "---\ntitle: Child page\nparent: 01K5Y2WE1C0MEPAGE000000001\n---\nInside.\n",
  "projects/demo/_project.md": "---\ntitle: Demo project\ntype: project\n---\nThe project.\n",
  "projects/demo/pages/roadmap.md": "---\ntitle: Roadmap\n---\n## Phase one\n\n- [ ] Ship it\n- [x] Plan it\n",
  "inbox/idea.md": "---\ntitle: An idea\n---\nThink about it.\n",
  "templates/paper.md": "---\ntitle: \"{{title}}\"\n---\n## Abstract\n",
};

let vault: MemoryVault;

// Panel behavior starts with the editor module available (and the "Move to"
// picker, which loads when it is opened); module-load latency is separate from
// the behavior asserted below.
beforeAll(async () => {
  await loadNotePage();
  await import("../features/workspace/overlays/MovePicker");
  await import("../features/workspace/overlays/Palette");
  await import("../features/workspace/overlays/ShortcutsHelp");
  await import("../features/stack/SideStack");
  // The palette's commands load on the first key that needs them (or in an idle moment, not in tests): a key is sync here.
  await loadCommands();
}, 120_000);

async function renderShell() {
  render(<AppShell connect={async () => ({ client: vault })} />);
  return screen.findByRole("navigation", { name: "Sidebar" });
}

beforeEach(() => {
  localStorage.clear();
  forgetTree();
  // The sidebar's views as they are before anyone arranges them.
  usePrefs.setState({ navPinned: null, sidebarSections: null, sidebarOff: null, foldedSections: [] });
  vault = new MemoryVault(SEED);
  useWorkspace.setState({ client: null, ready: false, notes: [], ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  useShell.setState({ sidebarOpen: true, focusMode: false, paletteOpen: false, shortcutsOpen: false, panels: [], sourceOpen: false });
});
afterEach(cleanup);

describe("AppShell", () => {
  it("opens the right panel only in the pane it is asked for", async () => {
    await renderShell();
    act(() => useWorkspace.getState().openPath("library/welcome.md"));
    act(() => useWorkspace.getState().splitRight({ view: "page", path: "projects/demo/pages/roadmap.md" }));
    const panes = await screen.findAllByRole("region", { name: "Pane" });
    expect(panes).toHaveLength(2);
    fireEvent.click(await within(panes[0]!).findByRole("button", { name: "Outline and details" }, { timeout: 20_000 }));
    expect(await within(panes[0]!).findByRole("complementary", { name: "Page details" }, { timeout: 20_000 })).toBeTruthy();
    expect(within(panes[1]!).queryByRole("complementary", { name: "Page details" })).toBeNull();
    // The other pane's own button opens its own.
    fireEvent.click(within(panes[1]!).getByRole("button", { name: "Outline and details" }));
    expect(await within(panes[1]!).findByRole("complementary", { name: "Page details" }, { timeout: 20_000 })).toBeTruthy();
    fireEvent.click(within(panes[0]!).getByRole("button", { name: "Outline and details" }));
    await expect.poll(() => within(panes[0]!).queryByRole("complementary", { name: "Page details" })).toBeNull();
    expect(within(panes[1]!).getByRole("complementary", { name: "Page details" })).toBeTruthy();
  }, 60_000);

  it("offers a new folder, one that is there or the example when no vault is chosen yet", async () => {
    render(<AppShell connect={async () => ({ client: null, choose: true })} />);
    // The chooser's code loads on first use.
    expect(await screen.findByRole("heading", { name: "Welcome to KastenFlow" }, { timeout: 20_000 })).toBeTruthy();
    for (const name of [/^Make a new folder for my notes/, /^Open one I have/, /^Look around first/]) expect(screen.getByRole("button", { name })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Sidebar" })).toBeNull();
  }, 30_000);

  it("lists the pinned views in their order, and the rest in All views", async () => {
    const sidebar = await renderShell();
    const labels = () => [...sidebar.querySelectorAll("button")].map((b) => b.textContent ?? "");
    const pinned = defaultPinned().map((id) => findNav(id as never)!);
    const at = pinned.map((n) => labels().findIndex((l) => l.startsWith(n.label)));
    expect(at.every((p) => p >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    // The others are in "All views", which opens over the sidebar and leaves it as it is.
    expect(within(sidebar).queryByRole("button", { name: /^All notes/ })).toBeNull();
    fireEvent.click(within(sidebar).getByRole("button", { name: "All views" }));
    const list = screen.getByRole("dialog", { name: "All views" });
    for (const item of availableNav()) expect(within(list).getByRole("row", { name: new RegExp(`^${item.label}`) }), item.label).toBeTruthy();
  });

  it("shows projects, pages and sub-pages from the vault", async () => {
    const sidebar = await renderShell();
    await screen.findByRole("treeitem", { name: "Demo project" });
    await unfold("Demo project");
    expect(titles("Projects")).toContain("Roadmap");
    expect(titles("Pages")).toEqual(["Welcome"]);
    await unfold("Welcome");
    expect(titles("Pages")).toEqual(["Welcome", "Child page"]);
    expect(within(sidebar).getByRole("button", { name: /Inbox/ }).textContent).toContain("1");
  });

  it("draws every default icon as a line icon, never as its name", async () => {
    const sidebar = await renderShell();
    await screen.findByRole("treeitem", { name: "Welcome" });
    const views = ["Inbox", "All notes", "Tasks", "Tags", "Whiteboards"];
    for (const name of views) {
      fireEvent.click(within(sidebar).getByRole("button", { name: "All views" }));
      fireEvent.click(within(screen.getByRole("dialog", { name: "All views" })).getByText(name));
      await act(async () => {});
      expect(document.body.textContent, name).not.toMatch(/icon:[a-z]/);
    }
    await click("Welcome");
    expect(document.body.textContent).not.toMatch(/icon:[a-z]/);
  });

  it("opens a page from the sidebar and goes back", async () => {
    const sidebar = await renderShell();
    fireEvent.click(await within(sidebar).findByText("Welcome"));
    const title = (await screen.findByRole("textbox", { name: "Page title" }, { timeout: 20_000 })) as HTMLTextAreaElement;
    expect(title.value).toBe("Welcome");
    expect(screen.getByRole("navigation", { name: "Where you are" }).textContent).toContain("Welcome");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Back" })));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Home");
  });

  it("finds pages and runs commands from the palette", async () => {
    const sidebar = await renderShell();
    await within(sidebar).findByText("Demo project");
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    // The palette's code loads on first use.
    const search = await screen.findByRole("combobox", { name: "Search" }, { timeout: 20_000 });
    fireEvent.change(search, { target: { value: "road" } });
    const results = await screen.findByRole("listbox", { name: "Results" });
    expect(results.querySelector('[aria-selected="true"]')?.textContent).toContain("Roadmap");
    fireEvent.change(search, { target: { value: "trash" } });
    expect(results.textContent).toContain("Go to Trash");
    fireEvent.keyDown(search, { key: "Enter" });
    expect(screen.queryByRole("dialog", { name: "Search and commands" })).toBeNull();
    // The Trash view loads its code when first opened; the view before it stays until then.
    expect(await screen.findByRole("heading", { level: 1, name: /Trash/ }, { timeout: 20_000 })).toBeTruthy();
  }, 60_000);

  it("captures a quick note into the Inbox", async () => {
    await renderShell();
    const input = await screen.findByRole("textbox", { name: "Quick note" });
    fireEvent.change(input, { target: { value: "Call the printer" } });
    await act(async () => fireEvent.submit(input.closest("form")!));
    await expect.poll(async () => (await vault.list()).map((n) => n.path)).toContain("inbox/call-the-printer.md");
    expect(await screen.findByText(/Kept “Call the printer” in the Inbox/)).toBeTruthy();
  });

  it("opens the box for a quick note with Ctrl+N over the page you read, and leaves you there", async () => {
    await renderShell();
    act(() => useWorkspace.getState().openPath("library/welcome.md"));
    const before = useWorkspace.getState().place;
    fireEvent.keyDown(window, { key: "n", ctrlKey: true });
    // The box's code loads on first use.
    const dialog = await screen.findByRole("dialog", { name: "Quick note" }, { timeout: 20_000 });
    const box = within(dialog).getByRole("textbox", { name: "Quick note" });
    expect(document.activeElement).toBe(box);
    fireEvent.change(box, { target: { value: "Half a thought" } });
    fireEvent.keyDown(box, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Quick note" })).toBeNull();
    fireEvent.keyDown(window, { key: "n", ctrlKey: true });
    const again = within(await screen.findByRole("dialog", { name: "Quick note" })).getByRole<HTMLTextAreaElement>("textbox", { name: "Quick note" });
    expect(again.value).toBe("Half a thought");
    await act(async () => void fireEvent.keyDown(again, { key: "Enter" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Quick note" })).toBeNull());
    expect((await vault.list()).map((n) => n.path)).toContain("inbox/half-a-thought.md");
    expect(useWorkspace.getState().place).toEqual(before);
  }, 60_000);

  it("moves a page to the trash with Undo", async () => {
    await renderShell();
    await screen.findByRole("treeitem", { name: "Welcome" });
    await choose("Welcome", /Move to Trash/);
    expect((await vault.list()).some((n) => n.path === "library/welcome.md")).toBe(false);
    expect(titles("Pages")).not.toContain("Welcome");
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: "Undo" })));
    expect((await vault.list()).some((n) => n.path === "library/welcome.md")).toBe(true);
  });

  it("moves an inbox note into a project", async () => {
    const sidebar = await renderShell();
    fireEvent.click(within(sidebar).getByRole("button", { name: /Inbox/ }));
    // The inbox's code is fetched when it is first opened.
    fireEvent.click(await screen.findByRole("button", { name: "Somewhere else" }, { timeout: 10_000 }));
    const picker = await screen.findByRole("dialog", { name: "Move to" });
    fireEvent.change(within(picker).getByRole("textbox"), { target: { value: "demo" } });
    await act(async () => fireEvent.keyDown(within(picker).getByRole("textbox"), { key: "Enter" }));
    await expect.poll(async () => (await vault.list()).map((n) => n.path)).toContain("projects/demo/cards/idea.md");
    expect(await screen.findByText(/Moved “An idea” to Demo project/)).toBeTruthy();
  });

  it("adds a loose page to a new project from the top bar", async () => {
    const sidebar = await renderShell();
    fireEvent.click(await within(sidebar).findByRole("treeitem", { name: "Welcome" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add to project" }));
    const picker = await screen.findByRole("dialog", { name: "Move to" });
    fireEvent.change(within(picker).getByRole("textbox"), { target: { value: "Garden plans" } });
    expect(within(picker).getByRole("option", { name: /New project “Garden plans”/ })).toBeTruthy();
    await act(async () => fireEvent.keyDown(within(picker).getByRole("textbox"), { key: "Enter" }));
    await expect.poll(async () => (await vault.list()).map((n) => n.path)).toEqual(expect.arrayContaining(["projects/garden-plans/_project.md", "projects/garden-plans/pages/welcome.md"]));
    // In a project now, the page offers no "Add to project" any more.
    await expect.poll(() => screen.queryByRole("button", { name: "Add to project" })).toBeNull();
  });

  it("sorts the inbox one note at a time with keys", async () => {
    // A clock that always moves on, so the card made here is the newest.
    let clock = Date.now();
    vault = new MemoryVault(SEED, undefined, () => (clock += 1000));
    await vault.create({ kind: "card", title: "Fresh thought", date: "2026-09-01" });
    const sidebar = await renderShell();
    fireEvent.click(within(sidebar).getByRole("button", { name: /Inbox/ }));
    const press = (key: string) =>
      act(async () => {
        fireEvent.keyDown(document.body, { key });
        fireEvent.keyUp(document.body, { key });
      });
    // Newest first: the card just made, then the seeded one.
    await screen.findByRole("heading", { level: 2, name: "Fresh thought" }, { timeout: 10_000 });
    await press("Delete");
    await expect.poll(async () => (await vault.list()).some((n) => n.title === "Fresh thought")).toBe(false);
    expect((await screen.findByRole("region", { name: "The whole text" })).textContent).toBe("Think about it.");
    // T tags it, with a new tag typed into the picker.
    await press("t");
    const tag = await screen.findByRole("textbox", { name: "Add tag" });
    fireEvent.change(tag, { target: { value: "someday" } });
    await act(async () => fireEvent.keyDown(tag, { key: "Enter" }));
    await expect.poll(async () => (await vault.read("inbox/idea.md")).meta.tags).toEqual(["someday"]);
    // P makes it a page, filed in Pages.
    await press("p");
    await expect.poll(async () => (await vault.list()).find((n) => n.title === "An idea")?.path).toBe("library/idea.md");
    expect((await vault.read("library/idea.md")).meta.kind).toBe("page");
    expect(await screen.findByText("Nothing to sort")).toBeTruthy();
  });

  it("gathers to-dos from every page and ticks them in the file", async () => {
    const sidebar = await renderShell();
    fireEvent.click(within(sidebar).getByRole("button", { name: "Tasks" }));
    const row = (await screen.findByRole("checkbox", { name: "Pick Ship it" })).closest<HTMLElement>("[data-row]")!;
    expect(screen.queryByRole("checkbox", { name: "Pick Plan it" })).toBeNull();
    await act(async () => fireEvent.click(within(row).getByRole("button", { name: "To do. Tick it" })));
    await expect.poll(async () => (await vault.read("projects/demo/pages/roadmap.md")).text).toContain("- [x] Ship it\n- [x] Plan it\n");
  });

  it("keeps the page and its caret when the title renames it", async () => {
    const sidebar = await renderShell();
    fireEvent.click(await within(sidebar).findByText("Welcome"));
    const title = (await screen.findByRole("textbox", { name: "Page title" }, { timeout: 20_000 })) as HTMLTextAreaElement;
    const editor = await screen.findByTestId("page-editor", {}, { timeout: 20_000 });
    await expect.poll(() => editor.querySelector(".ProseMirror") !== null, { timeout: 20_000 }).toBe(true);
    const prose = editor.querySelector(".ProseMirror");
    fireEvent.change(title, { target: { value: "Start here" } });
    await act(async () => {
      fireEvent.blur(title);
      await flushOpenPage();
    });
    expect(useWorkspace.getState().place.path).toBe("library/start-here.md");
    expect((await vault.read("library/start-here.md")).text).toContain("title: Start here\n");
    // The same editor, not a new one: what was being typed stays.
    expect(screen.getByTestId("page-editor")).toBe(editor);
    expect(editor.querySelector(".ProseMirror")).toBe(prose);
  });

  it("renames a page from the sidebar and updates links to it", async () => {
    await renderShell();
    await screen.findByRole("treeitem", { name: "Demo project" });
    await unfold("Demo project");
    await choose("Roadmap", /Rename/);
    const input = screen.getByRole("textbox", { name: "New title for Roadmap" });
    fireEvent.change(input, { target: { value: "Plan of record" } });
    await act(async () => fireEvent.keyDown(input, { key: "Enter" }));
    expect((await vault.read("projects/demo/pages/plan-of-record.md")).text).toContain("title: Plan of record\n");
    expect((await vault.read("library/welcome.md")).text).toContain("Hello [[Plan of record]].");
    expect(await screen.findByRole("treeitem", { name: "Plan of record" })).toBeTruthy();
  });

  it("renames the open page from the sidebar in the pane it is open in", async () => {
    await renderShell();
    // Welcome on the left, Roadmap focused on the right.
    await act(async () => useWorkspace.getState().openPath("library/welcome.md"));
    await act(async () => useWorkspace.getState().openPath("projects/demo/pages/roadmap.md", "split"));
    await expect.poll(() => screen.queryAllByRole("textbox", { name: "Page title" }).length, { timeout: 20_000 }).toBe(2);
    // Its project is open, as it holds the open page.
    await choose("Roadmap", /Rename/);
    const focused = document.activeElement as HTMLTextAreaElement;
    expect(focused.getAttribute("aria-label")).toBe("Page title");
    expect(focused.value).toBe("Roadmap");
  });

  it("hides the sidebar, and says the notes live in this browser", async () => {
    await renderShell();
    fireEvent.click(screen.getByRole("button", { name: "Hide sidebar" }));
    expect(screen.queryByRole("navigation", { name: "Sidebar" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show sidebar" }));
    expect(screen.getByRole("navigation", { name: "Sidebar" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Preview: vault, backup and settings" }));
    expect(screen.getByText(/^Your notes are kept (in this browser|until you reload)\.$/)).toBeTruthy();
  });

  it("takes the keys to the page as the sidebar goes, and back into it as it comes again", async () => {
    await renderShell();
    const tree = screen.getByRole("tree");
    const toggle = () => act(async () => void fireEvent.keyDown(document.activeElement!, { key: "\\", ctrlKey: true }));
    act(() => tree.focus());
    await toggle();
    expect(screen.queryByRole("navigation", { name: "Sidebar" })).toBeNull();
    expect(document.activeElement?.closest("[data-scroll-root]")).toBeTruthy();
    await toggle();
    expect(document.activeElement).toBe(tree);
    // Whoever went on in the page stays there.
    await toggle();
    fireEvent.pointerDown(document.activeElement!);
    await toggle();
    expect(tree.contains(document.activeElement)).toBe(false);
  });

  it("resizes the sidebar from its edge, and remembers the width", async () => {
    await renderShell();
    const edge = () => screen.getByRole("separator", { name: "Resize the sidebar" });
    const width = () => edge().closest<HTMLElement>(".side-dock")!.style.getPropertyValue("--side-w");
    expect(width()).toBe("240px");
    fireEvent.keyDown(edge(), { key: "End" });
    expect(width()).toBe("440px");
    expect(JSON.parse(localStorage.getItem("kasten.prefs")!).sidebarWidth).toBe(440);
    // Kept for the next start; a double-click goes back to the usual width.
    cleanup();
    await renderShell();
    expect(width()).toBe("440px");
    fireEvent.doubleClick(edge());
    expect(width()).toBe("240px");
  });

  it("brings a hidden sidebar out at the window's edge, over the page, until the pointer leaves it", async () => {
    useShell.setState({ sidebarOpen: false });
    render(<AppShell connect={async () => ({ client: vault })} />);
    await screen.findByRole("region", { name: "Pane" });
    const dock = document.querySelector<HTMLElement>(".side-dock")!;
    const slide = dock.querySelector<HTMLElement>(".side-slide")!;
    expect(screen.queryByRole("navigation", { name: "Sidebar" })).toBeNull();
    fireEvent.pointerEnter(dock.querySelector(".side-edge")!);
    await screen.findByRole("navigation", { name: "Sidebar" });
    expect(dock.dataset.state).toBe("over");
    // A click on a page there leaves it out.
    fireEvent.pointerEnter(slide);
    await screen.findByRole("treeitem", { name: "Welcome" });
    await click("Welcome");
    expect(dock.dataset.state).toBe("over");
    fireEvent.pointerLeave(slide);
    await waitFor(() => expect(dock.dataset.state).toBe("hidden"));
    expect(useShell.getState().sidebarOpen).toBe(false);
  });

  it("explains when no vault is open", async () => {
    render(<AppShell connect={async () => ({ client: null, problem: "No vault configured." })} />);
    expect(await screen.findByText("No vault configured.")).toBeTruthy();
  });

  it("goes from tab to tab with the arrow keys, Home and End", async () => {
    await renderShell();
    await screen.findByRole("treeitem", { name: "Welcome" });
    await click("Welcome", "Pages", { ctrlKey: true });
    const tabs = screen.getAllByRole("tablist", { name: "Tabs" })[0]!;
    const tab = (name: RegExp) => within(tabs).getByRole("tab", { name });
    expect(tab(/Welcome/).getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(tab(/Welcome/), { key: "ArrowRight" });
    expect(tab(/Home/).getAttribute("aria-selected")).toBe("true");
    await waitFor(() => expect(document.activeElement).toBe(tab(/Home/)));
    fireEvent.keyDown(tab(/Home/), { key: "End" });
    expect(tab(/Welcome/).getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(tab(/Welcome/), { key: "ArrowLeft" });
    expect(tab(/Home/).getAttribute("aria-selected")).toBe("true");
  });

  it("opens pages in tabs, a split and the side stack", async () => {
    await renderShell();
    await screen.findByRole("treeitem", { name: "Welcome" });
    await click("Welcome", "Pages", { ctrlKey: true });
    const tabs = screen.getAllByRole("tablist", { name: "Tabs" })[0]!;
    expect(within(tabs).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Home", "👋Welcome"]);
    // Views wear the sidebar's line icons; pages keep their own emoji.
    expect(within(tabs).getAllByRole("tab")[0]!.querySelector(".kasten-tab-icon svg")).toBeTruthy();
    expect(within(tabs).getByRole("tab", { name: /Welcome/ }).getAttribute("aria-selected")).toBe("true");
    // Close it again, then reopen it with Ctrl+Shift+T.
    fireEvent.keyDown(within(tabs).getByRole("tab", { name: /Welcome/ }), { key: "Delete" });
    expect(within(tabs).getAllByRole("tab")).toHaveLength(1);
    fireEvent.keyDown(window, { key: "T", ctrlKey: true, shiftKey: true });
    expect(await within(tabs).findByRole("tab", { name: /Welcome/ })).toBeTruthy();
    // Ctrl+Alt+→ splits; a second pane appears with its own tabs.
    fireEvent.keyDown(window, { key: "ArrowRight", ctrlKey: true, altKey: true });
    expect(screen.getAllByRole("region", { name: "Pane" })).toHaveLength(2);
    // Shift+click opens a page in the side stack.
    await click("Welcome", "Pages", { shiftKey: true });
    const stack = await screen.findByRole("complementary", { name: "Side stack" }, { timeout: 20_000 });
    expect(within(stack).getByRole("article", { name: "Welcome" })).toBeTruthy();
    // Closing the last card closes the stack.
    fireEvent.click(within(stack).getByRole("button", { name: "Close card" }));
    expect(screen.queryByRole("complementary", { name: "Side stack" })).toBeNull();
  });

  it("folds a sidebar section away, and remembers it", async () => {
    await renderShell();
    await screen.findByRole("treeitem", { name: "Welcome" });
    expect(row("Pages").getAttribute("aria-expanded")).toBe("true");
    const arrow = () => fireEvent.click(row("Pages").querySelector(".side-head-fold")!);
    act(arrow);
    expect(row("Pages").getAttribute("aria-expanded")).toBe("false");
    expect(noRow("Welcome")).toBe(true);
    expect(JSON.parse(localStorage.getItem("kasten.prefs")!).foldedSections).toEqual(["Pages"]);
    act(arrow);
    expect(row("Welcome")).toBeTruthy();
  });
});
