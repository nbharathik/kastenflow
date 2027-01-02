// The sub-pages under a page's text, opened the way a click says, with the
// Open menu on right-click.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OpenMenuHost } from "../../../shell/open-menu";
import type { NoteMeta, VaultClient } from "../../../lib/vault/types";
import { usePeek } from "../../peek/store";
import { usePrefs } from "../prefs";
import { useWorkspace } from "../store";
import { derive } from "../store-layout";
import { initialLayout } from "../tabs";
import { registerPage } from "./open-page";
import { usePageLayouts } from "./page-layout";
import type { PageSession } from "./page-session";
import { SubPages } from "./SubPages";

function note(path: string, title: string, extra: Partial<NoteMeta> = {}): NoteMeta {
  return {
    path,
    id: title,
    title,
    kind: "page",
    icon: null,
    cover: null,
    parent: null,
    project: null,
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

const PARENT = note("library/parent.md", "Parent");
const CHILD = note("library/child.md", "Child", { parent: "Parent" });
const SECOND = note("library/second.md", "Second", { parent: "Parent" });
const NOTES = [PARENT, CHILD, SECOND];

const state = () => useWorkspace.getState();
const paneTabs = (pane: number) => state().layout.panes[pane]!.tabs.map((t) => t.place.path ?? t.place.view);

function show() {
  useWorkspace.setState({ notes: NOTES, ...derive(initialLayout({ view: "page", path: PARENT.path })), stack: [], stackOpen: false, recent: [], toasts: [] });
  render(
    <>
      <SubPages note={PARENT} />
      <OpenMenuHost />
    </>,
  );
  return { child: screen.getByRole("button", { name: /Child/ }), second: screen.getByRole("button", { name: /Second/ }) };
}

beforeEach(() => {
  localStorage.clear();
  usePrefs.setState({ newTabs: false, pageLinksOpen: "here", rightReplaces: true });
  usePeek.setState({ peek: null });
});
afterEach(cleanup);

describe("the sub-pages under a text", () => {
  it("are those the text does not link to", async () => {
    let text = "See [[Child]] and [[Second]].";
    const heard = new Set<() => void>();
    const body = { get: () => text, set() {}, subscribe: (one: () => void) => (heard.add(one), () => void heard.delete(one)) };
    useWorkspace.setState({ notes: NOTES });
    render(<SubPages note={PARENT} body={body} />);
    expect(screen.queryByRole("region")).toBeNull();
    text = "See [[Child]].";
    heard.forEach((one) => one());
    expect((await screen.findByRole("region", { name: "Sub-pages" })).textContent?.trim()).toBe("Second");
  });

  it("are all there is: no row to make one, and nothing for a page without any", () => {
    show();
    expect(screen.getAllByRole("button").map((b) => b.textContent?.trim())).toEqual(["Child", "Second"]);
    cleanup();
    render(<SubPages note={CHILD} />);
    expect(screen.queryByRole("region")).toBeNull();
  });
});

describe("the pages of a project under its text", () => {
  const project = (props: Record<string, unknown>) => note("projects/demo/_project.md", "Demo", { kind: "project", project: "demo", props });
  const inside = Array.from({ length: 20 }, (_, i) => note(`projects/demo/pages/p${i}.md`, `Page ${i}`, { project: "demo" }));
  const archived = note("projects/old/_project.md", "Old", { kind: "project", project: "old", parent: "Demo", props: { archived: true } });
  const rows = () => within(screen.getByRole("region", { name: "Sub-pages" })).getAllByRole("button").map((b) => b.textContent?.trim());

  it("are all of them where its home is off, the first of many with a button for the rest", () => {
    const demo = project({ home: false });
    useWorkspace.setState({ notes: [demo, ...inside, archived] });
    render(<SubPages note={demo} />);
    expect(rows()).toHaveLength(16);
    fireEvent.click(screen.getByRole("button", { name: "Show all 20" }));
    expect(rows()).toHaveLength(20);
    expect(rows()).not.toContain("Old");
  });

  it("are not said twice where its home shows them", () => {
    const demo = project({});
    useWorkspace.setState({ notes: [demo, ...inside] });
    render(<SubPages note={demo} />);
    expect(screen.queryByRole("region")).toBeNull();
  });
});

describe("their rows", () => {
  it("opens a sub-page in place on a plain click", async () => {
    const { child } = show();
    fireEvent.click(child);
    expect(state().place.path).toBe("library/child.md");
    expect(paneTabs(0)).toHaveLength(1);
  });

  it("follows the default chosen in Settings on a plain click, and the keys over it", async () => {
    usePrefs.setState({ pageLinksOpen: "tab" });
    const { child, second } = show();
    fireEvent.click(child);
    expect(paneTabs(0)).toEqual(["library/parent.md", "library/child.md"]);
    // A key means what it says, whatever the default.
    fireEvent.click(second, { ctrlKey: true, altKey: true });
    expect(state().layout.panes).toHaveLength(2);
    expect(paneTabs(1)).toEqual(["library/second.md"]);
  });

  it("follows the page's own `opens` over Settings", async () => {
    usePrefs.setState({ pageLinksOpen: "tab" });
    const session = { path: PARENT.path } as PageSession;
    const forget = registerPage(session, () => {}, () => {});
    usePageLayouts.setState({ of: new Map([[session, { opens: "right" }]]) });
    try {
      const { child } = show();
      fireEvent.click(child);
      expect(state().layout.panes).toHaveLength(2);
      expect(paneTabs(1)).toEqual(["library/child.md"]);
    } finally {
      forget();
      usePageLayouts.setState({ of: new Map() });
    }
  });

  it("opens a tab on a middle click", async () => {
    const { second } = show();
    fireEvent(second, new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }));
    expect(paneTabs(0)).toEqual(["library/parent.md", "library/second.md"]);
  });

  it("shows the Open menu on right-click", async () => {
    const { child, second } = show();
    for (const link of [child, second]) {
      fireEvent.contextMenu(link, { clientX: 20, clientY: 20 });
      const menu = screen.getByRole("menu", { name: "Open" });
      expect(within(menu).getByRole("menuitem", { name: "Open beside" })).toBeTruthy();
      expect(within(menu).getByRole("menuitem", { name: /^Copy link/ })).toBeTruthy();
      fireEvent.keyDown(document.activeElement!, { key: "Escape" });
      expect(screen.queryByRole("menu")).toBeNull();
    }
    fireEvent.contextMenu(child);
    fireEvent.click(screen.getByRole("menuitem", { name: "Open in" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /^Center peek/ }));
    expect(usePeek.getState().peek).toEqual({ path: "library/child.md", mode: "center" });
  });

  it("puts a sub-page elsewhere in the list with Alt and an arrow", async () => {
    const reorderChildren = vi.fn(async (_path: string, order: string[]) => ({ meta: { ...PARENT, childrenOrder: order } }));
    show();
    act(() => useWorkspace.setState({ client: { reorderChildren } as unknown as VaultClient }));
    fireEvent.keyDown(screen.getByRole("button", { name: /Second/ }), { key: "ArrowUp", altKey: true });
    await expect.poll(() => reorderChildren.mock.calls[0]).toEqual([PARENT.path, ["Second", "Child"]]);
    await expect.poll(() => [...document.querySelectorAll("[data-sub-page]")].map((row) => row.textContent?.trim())).toEqual(["Second", "Child"]);
  });
});
