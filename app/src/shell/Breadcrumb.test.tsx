// The path above a page: clicks with keys, the Open menu, what is beside each part, and the parents a long one leaves out.

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePeek } from "../features/peek/store";
import { useTags } from "../features/tags/store";
import { newPlace, TERMINAL_VIEW } from "../features/terminal/store";
import { usePrefs } from "../features/workspace/prefs";
import { newDraft } from "../features/workspace/drafts";
import { useWorkspace } from "../features/workspace/store";
import { derive } from "../features/workspace/store-layout";
import { initialLayout } from "../features/workspace/tabs";
import { fetchPutOff } from "../lib/later";
import type { NoteMeta } from "../lib/vault/types";
import { faceWithout } from "../plugins/off";
import { OpenMenuHost } from "./open-menu";
import { pagePath } from "./path";
import { TopBar } from "./TopBar";

function note(path: string, title: string, extra: Partial<NoteMeta> = {}): NoteMeta {
  return {
    path,
    id: title,
    title,
    kind: path.endsWith("_project.md") ? "project" : "page",
    icon: null,
    cover: null,
    parent: null,
    project: "demo",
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

/** Demo > One > Two > Three > Four: a chain longer than the breadcrumb shows. */
const NOTES = [
  note("projects/demo/_project.md", "Demo"),
  note("projects/demo/pages/one.md", "One"),
  note("projects/demo/pages/two.md", "Two", { parent: "One" }),
  note("projects/demo/pages/three.md", "Three", { parent: "Two" }),
  note("projects/demo/pages/four.md", "Four", { parent: "Three" }),
];

const state = () => useWorkspace.getState();
const paneTabs = (pane: number) => state().layout.panes[pane]!.tabs.map((t) => t.place.path ?? t.place.view);

function bar(path = "projects/demo/pages/four.md") {
  useWorkspace.setState({ notes: NOTES, ...derive(initialLayout({ view: "page", path })), stack: [], stackOpen: false, recent: [], toasts: [] });
  render(
    <>
      <TopBar pane={state().layout.panes[0]!} />
      <OpenMenuHost />
    </>,
  );
  return screen.getByRole("navigation", { name: "Where you are" });
}

beforeEach(() => {
  localStorage.clear();
  usePrefs.setState({ newTabs: false, pageLinksOpen: "here", rightReplaces: true });
  usePeek.setState({ peek: null });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the breadcrumb", () => {
  it("says where the sidebar shows a page of no project: in Pages, or in its folder", () => {
    const first = (n: NoteMeta) => pagePath([n], n)[0]!.label;
    const loose = note("library/plan.md", "Plan");
    expect(first({ ...loose, kind: "page", project: null, parent: null })).toBe("Pages");
    expect(first({ ...loose, path: "Areas/Health/run.md", kind: "page", project: null, parent: null })).toBe("Areas/Health");
  });

  it("is the same over a project's page and over its other views, also where the project is in another page", () => {
    const names = () => [...screen.getByRole("navigation", { name: "Where you are" }).querySelectorAll("[data-crumb]")].map((c) => c.textContent);
    const over = (view: "page" | "overview" | "journal", notes: NoteMeta[], path: string) => {
      useWorkspace.setState({ notes, ...derive(initialLayout({ view, path })) });
      render(<TopBar pane={state().layout.panes[0]!} />);
      const said = names();
      cleanup();
      return said;
    };
    const demo = NOTES[0]!.path;
    expect([over("page", NOTES, demo), over("overview", NOTES, demo)]).toEqual(Array(2).fill(["Pages", "Demo"]));
    const inYear = [note("library/year.md", "This year", { project: null }), { ...NOTES[0]!, parent: "This year" }];
    expect([over("page", inYear, demo), over("overview", inYear, demo)]).toEqual(Array(2).fill(["This year", "Demo"]));
    expect(over("journal", inYear, "projects/demo/journal/2026-05-02.md").slice(0, 2)).toEqual(["This year", "Demo"]);
  });

  it("lists beside a project what stands beside it in the sidebar: the other pages and projects at the top", async () => {
    useWorkspace.setState({ notes: [...NOTES, note("library/plan.md", "Plan", { project: null }), note("projects/garden/_project.md", "Garden", { project: "garden" })], ...derive(initialLayout({ view: "overview", path: NOTES[0]!.path })) });
    render(<TopBar pane={state().layout.panes[0]!} />);
    fireEvent.click(screen.getByRole("button", { name: "Beside Demo" }));
    const list = await screen.findByRole("dialog", { name: "Beside Demo" });
    expect(within(list).getAllByRole("option").map((o) => o.textContent)).toEqual(["Demo", "Garden", "Plan"]);
  });

  it("is Home itself for the page that is Home, and begins with it for a page under it", () => {
    const own = note("library/home.md", "My Home", { project: null, props: { home: true } });
    const under = note("library/sub.md", "Under it", { project: null, parent: "My Home" });
    const notes = [own, under];
    expect(pagePath(notes, own).map((part) => part.label)).toEqual(["My Home"]);
    const path = pagePath(notes, under);
    expect(path.map((part) => part.label)).toEqual(["My Home", "Under it"]);
    useWorkspace.setState({ notes, ...derive(initialLayout({ view: "page", path: under.path })), stack: [], stackOpen: false, recent: [], toasts: [] });
    path[0]!.onOpen!({} as never);
    expect(state().place).toEqual({ view: "page", path: own.path });
  });

  it("leaves the middle of a long chain out, and lists it behind the dots", () => {
    // Each part is 120 wide, in a row of 584 with the page's buttons at its end: the middle gives way.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 120, left: 0, right: 120, top: 0, bottom: 28 } as DOMRect);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(584);
    const crumbs = bar();
    const names = () => [...crumbs.querySelectorAll("button:not(.ui-panebar-slot)")].map((b) => b.textContent?.trim());
    expect(names()).toEqual(["Demo", "…", "Three", "Four"]);
    // The dots are a button that names what it holds, and opens a menu of the parents left out.
    fireEvent.click(within(crumbs).getByRole("button", { name: "Show the parents left out" }));
    const left = within(screen.getByRole("menu", { name: "Show the parents left out" })).getAllByRole("menuitem");
    expect(left.map((item) => item.textContent)).toEqual(["One", "Two"]);
    fireEvent.click(left[0]!);
    expect(state().place).toEqual({ view: "page", path: "projects/demo/pages/one.md" });
  });

  it("goes to a parent on a plain click, in the tab you are in", () => {
    const crumbs = bar();
    fireEvent.click(within(crumbs).getByRole("button", { name: "Three" }));
    expect(state().place.path).toBe("projects/demo/pages/three.md");
    expect(paneTabs(0)).toHaveLength(1);
  });

  it("opens a parent as the keys say: a tab, the stack, a split, the pane to the right", () => {
    const crumbs = bar();
    const three = () => within(screen.getByRole("navigation", { name: "Where you are" })).getByRole("button", { name: "Three" });
    fireEvent.click(three(), { ctrlKey: true });
    expect(paneTabs(0)).toEqual(["projects/demo/pages/four.md", "projects/demo/pages/three.md"]);
    fireEvent.click(within(crumbs).getByRole("button", { name: "Two" }), { shiftKey: true });
    expect(state().stack).toEqual(["projects/demo/pages/two.md"]);
    fireEvent.click(within(crumbs).getByRole("button", { name: "Demo" }), { ctrlKey: true, altKey: true });
    expect(state().layout.panes).toHaveLength(2);
    expect(paneTabs(1)).toEqual(["projects/demo/_project.md"]);
  });

  it("opens a tab on a middle click", () => {
    const crumbs = bar();
    fireEvent(within(crumbs).getByRole("button", { name: "Three" }), new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }));
    expect(paneTabs(0)).toContain("projects/demo/pages/three.md");
  });

  it("shows the Open menu on right-click", () => {
    const crumbs = bar();
    fireEvent.contextMenu(within(crumbs).getByRole("button", { name: "Two" }), { clientX: 30, clientY: 30 });
    const menu = screen.getByRole("menu", { name: "Open" });
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Open beside" }));
    expect(usePeek.getState().peek).toEqual({ path: "projects/demo/pages/two.md", mode: "side" });
  });

  it("lists what is beside a part, filters it by typing and opens it with Enter", async () => {
    const crumbs = bar();
    useWorkspace.setState({ notes: [...NOTES, note("projects/demo/pages/tides.md", "Tides"), note("projects/demo/pages/tents.md", "Tents")] });
    fireEvent.keyDown(within(crumbs).getByRole("button", { name: "One" }), { key: "ArrowDown" });
    const list = await screen.findByRole("dialog", { name: "Beside One" });
    expect(within(list).getAllByRole("option").map((o) => o.textContent)).toEqual(expect.arrayContaining(["One", "Tides", "Tents"]));
    const field = within(list).getByRole("combobox");
    // What is typed goes into the field, letter after letter.
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "t" } });
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "tid" } });
    expect(within(list).getAllByRole("option").map((o) => o.textContent)).toEqual(["Tides"]);
    fireEvent.keyDown(field, { key: "Enter" });
    expect(state().place.path).toBe("projects/demo/pages/tides.md");
  });

  it("has an arrow before each part that lists what is beside it, before the open page's too", async () => {
    const crumbs = bar();
    const arrows = within(crumbs).getAllByRole("button", { name: /^Beside / });
    expect(arrows.map((b) => b.getAttribute("aria-label"))).toEqual(["Beside One", "Beside Two", "Beside Three", "Beside Four"]);
    // Tab goes to the names, where the down arrow opens the same list.
    expect(arrows.map((b) => b.tabIndex)).toEqual([-1, -1, -1, -1]);
    fireEvent.click(arrows[3]!);
    const list = await screen.findByRole("dialog", { name: "Beside Four" });
    expect(within(list).getAllByRole("option").map((o) => o.textContent)).toContain("Four");
    expect(arrows[3]!.getAttribute("aria-expanded")).toBe("true");
  });

  it("names the open page as the last one, a link too: a press goes to its top", () => {
    const crumbs = bar();
    const pane = state().layout.panes[0]!.id;
    const view = document.body.appendChild(Object.assign(document.createElement("div"), { innerHTML: `<div data-pane-id="${pane}"><div data-scroll-root=""></div></div>` }));
    const top = vi.fn();
    (view.querySelector("[data-scroll-root]") as HTMLElement).scrollTo = top as never;
    const own = within(crumbs).getByRole("button", { name: "Four" });
    expect(own.getAttribute("aria-current")).toBe("page");
    fireEvent.click(own);
    expect(top).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
    expect(paneTabs(0)).toHaveLength(1);
    // With a key it is as any other link.
    fireEvent.click(own, { shiftKey: true });
    expect(state().stack).toEqual(["projects/demo/pages/four.md"]);
    view.remove();
  });

  it("leads from a database back to the page it stands in: the one it was opened from, else where it was made", async () => {
    const pages = [...NOTES, note("library/old.md", "Old", { project: null, created: "2025-01-02" }), note("library/new.md", "New", { project: null, created: "2026-05-02" })];
    const backlinks = vi.fn(async () => [{ path: "projects/demo/pages/two.md", title: "Two", icon: null, snippet: "" }, { path: "library/new.md", title: "New", icon: null, snippet: "" }, { path: "library/old.md", title: "Old", icon: null, snippet: "" }]);
    useTags.setState({ schemas: [{ name: "venue", path: "tags/venue.yaml", properties: [], views: [] } as never] });
    useWorkspace.setState({ client: { backlinks } as never, notes: pages, ...derive(initialLayout({ view: "tags", path: "#venue" })) });
    const names = () => [...screen.getByRole("navigation", { name: "Where you are" }).querySelectorAll("[data-crumb]")].map((c) => c.textContent);
    const { rerender } = render(<TopBar pane={state().layout.panes[0]!} />);
    await vi.waitFor(() => expect(names()).toEqual(["Pages", "Old", "#venue"]));
    expect(backlinks).toHaveBeenCalledWith("tags/venue.yaml");
    const pane = state().layout.panes[0]!;
    rerender(<TopBar pane={{ ...pane, tabs: [{ ...pane.tabs[0]!, back: [{ view: "page", path: "projects/demo/pages/two.md" }, { view: "home" }] }] }} />);
    expect(names()).toEqual(["Demo", "One", "Two", "#venue"]);
  });

  it("names a terminal as its view, never by its inner id", () => {
    const { path } = newPlace();
    useWorkspace.setState({ notes: NOTES, ...derive(initialLayout({ view: TERMINAL_VIEW, path })) });
    render(<TopBar pane={state().layout.panes[0]!} />);
    const where = screen.getByRole("navigation", { name: "Where you are" });
    expect(where.textContent).toBe("Terminal");
    // Nor on its tab while the plugin loads.
    expect(faceWithout(TERMINAL_VIEW, path)?.title).toBe("Terminal");
  });

  it("shows a diagram under its project", () => {
    useWorkspace.setState({ notes: NOTES, ...derive(initialLayout({ view: "plugin:diagrams", path: "projects/demo/diagrams/Login-flow.drawio" })) });
    render(<TopBar pane={state().layout.panes[0]!} />);
    const where = screen.getByRole("navigation", { name: "Where you are" });
    expect([...where.querySelectorAll("[data-crumb]")].map((c) => c.textContent)).toEqual(["Demo", "Login flow"]);
  });

  it("says where a page will be before it is made", () => {
    const names = (path: string) => {
      const crumbs = [...bar(path).querySelectorAll("[data-crumb]")].map((c) => c.textContent);
      cleanup();
      return crumbs;
    };
    expect(names(newDraft({ kind: "page", title: "", parent: "projects/demo/pages/one.md" }))).toEqual(["Demo", "One", "New page"]);
    expect(names(newDraft({ kind: "page", title: "", project: "demo" }))).toEqual(["Demo", "New page"]);
    expect(names(newDraft({ kind: "page", title: "" }))).toEqual(["Pages", "New page"]);
  });

  it("shows no dots when the chain is short", () => {
    const crumbs = bar("projects/demo/pages/two.md");
    expect(within(crumbs).queryByRole("button", { name: "Show the parents left out" })).toBeNull();
  });
});

describe("the page menu", () => {
  it("opens the page in a side peek, and offers where it opens when clicked", async () => {
    await fetchPutOff();
    bar();
    fireEvent.click(screen.getByRole("button", { name: "Page options" }));
    // The entries load when the menu is first opened.
    expect(await within(screen.getByRole("menu", { name: "Page options" })).findByRole("menuitem", { name: "Always open in" })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("menu", { name: "Page options" })).getByRole("menuitem", { name: "Open in" }));
    const labels = within(screen.getByRole("menu", { name: "Open in" })).getAllByRole("menuitem").map((el) => el.querySelector("span.flex-1")?.textContent);
    expect(labels).toContain("Side peek");
    fireEvent.click(screen.getByRole("menuitem", { name: "Side peek" }));
    expect(usePeek.getState().peek).toEqual({ path: "projects/demo/pages/four.md", mode: "side" });
  });
});
