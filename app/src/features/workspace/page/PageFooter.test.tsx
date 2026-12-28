// The footer of a page: its sub-pages and the pages that link to it, opened
// the way a click says, with the Open menu on right-click.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OpenMenuHost } from "../../../shell/open-menu";
import type { NoteMeta, VaultClient } from "../../../lib/vault/types";
import { usePeek } from "../../peek/store";
import { usePrefs } from "../prefs";
import { useWorkspace } from "../store";
import { useUndo } from "../undo";
import { derive } from "../store-layout";
import { initialLayout } from "../tabs";
import { registerPage } from "./open-page";
import { usePageLayouts } from "./page-layout";
import type { PageSession } from "./page-session";
import { PageFooter } from "./PageFooter";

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
const LINKER = note("library/linker.md", "Linker");
const NOTES = [PARENT, CHILD, LINKER];

/** A vault that knows one backlink: "Linker" links to the parent. */
const client = {
  backlinks: async () => [{ path: "library/linker.md", title: "Linker", icon: null, snippet: "see [[Parent]]" }],
} as unknown as VaultClient;

const state = () => useWorkspace.getState();
const { create } = state();
const paneTabs = (pane: number) => state().layout.panes[pane]!.tabs.map((t) => t.place.path ?? t.place.view);

async function footer() {
  // Left open before the two toggles became one.
  localStorage.setItem("kasten.disclosure.page.backlinks", "1");
  useWorkspace.setState({ notes: NOTES, ...derive(initialLayout({ view: "page", path: PARENT.path })), stack: [], stackOpen: false, recent: [], toasts: [] });
  render(
    <>
      <PageFooter note={PARENT} client={client} />
      <OpenMenuHost />
    </>,
  );
  return { child: screen.getByRole("button", { name: /Child/ }), linker: await screen.findByRole("button", { name: /Linker/ }) };
}

beforeEach(() => {
  localStorage.clear();
  usePrefs.setState({ newTabs: false, pageLinksOpen: "here", rightReplaces: true });
  usePeek.setState({ peek: null });
});
afterEach(() => {
  cleanup();
  useWorkspace.setState({ create });
});

describe("the page footer", () => {
  it("lists only the sub-pages the text does not link to, and counts the links in one line", async () => {
    await footer();
    expect(await screen.findByRole("button", { name: "1 link, details" })).toBeTruthy();
    cleanup();
    let text = "See [[Child]].";
    const heard = new Set<() => void>();
    const body = { get: () => text, set() {}, subscribe: (one: () => void) => (heard.add(one), () => void heard.delete(one)) };
    render(<PageFooter note={PARENT} client={client} body={body} />);
    expect(screen.queryByRole("region", { name: "Sub-pages" })).toBeNull();
    text = "Nothing.";
    heard.forEach((one) => one());
    expect(await screen.findByRole("region", { name: "Sub-pages" })).toBeTruthy();
  });
});

describe("the row that makes a sub-page", () => {
  it("makes the page under this one from the title typed in place, and opens it", async () => {
    await footer();
    const made = note("library/packing.md", "Packing", { parent: "Parent" });
    const create = vi.fn(async () => {
      useWorkspace.setState({ notes: [...NOTES, made] });
      return { meta: made, text: "", hash: "" };
    });
    useWorkspace.setState({ create });
    fireEvent.click(screen.getByRole("button", { name: "New sub-page" }));
    const field = screen.getByRole("textbox", { name: "Title of the new sub-page" });
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: " Packing " } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(await screen.findByRole("button", { name: /Packing/ })).toBeTruthy();
    expect(create).toHaveBeenCalledWith({ kind: "page", title: "Packing", parent: PARENT.path }, false);
    expect(state().place.path).toBe(made.path);
    expect(useUndo.getState().done.at(-1)?.text).toBe("Made “Packing”");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("makes nothing on Escape or without a title, and keeps the title when it is refused", async () => {
    await footer();
    const create = vi.fn(async () => null);
    useWorkspace.setState({ create });
    const start = () => fireEvent.click(screen.getByRole("button", { name: "New sub-page" }));
    const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Title of the new sub-page" });
    start();
    fireEvent.change(field(), { target: { value: "Packing" } });
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "New sub-page" }));
    start();
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(create).not.toHaveBeenCalled();
    start();
    fireEvent.change(field(), { target: { value: "Packing" } });
    await act(async () => void fireEvent.keyDown(field(), { key: "Enter" }));
    expect(create).toHaveBeenCalledTimes(1);
    expect(field().value).toBe("Packing");
    expect(state().place.path).toBe(PARENT.path);
  });

  it("is not on a journal day or a template", () => {
    for (const other of [note("journal/2026-10-01.md", "2026-10-01", { kind: "journal" }), note("templates/plan.md", "Plan")]) {
      render(<PageFooter note={other} client={client} />);
      expect(screen.queryByRole("button", { name: "New sub-page" })).toBeNull();
      cleanup();
    }
  });
});

describe("the page footer's links", () => {
  it("opens a sub-page or a backlink in place on a plain click", async () => {
    const { child } = await footer();
    fireEvent.click(child);
    expect(state().place.path).toBe("library/child.md");
    expect(paneTabs(0)).toHaveLength(1);
  });

  it("follows the default chosen in Settings on a plain click, and the keys over it", async () => {
    usePrefs.setState({ pageLinksOpen: "tab" });
    const { child, linker } = await footer();
    fireEvent.click(child);
    expect(paneTabs(0)).toEqual(["library/parent.md", "library/child.md"]);
    // A key means what it says, whatever the default.
    fireEvent.click(linker, { ctrlKey: true, altKey: true });
    expect(state().layout.panes).toHaveLength(2);
    expect(paneTabs(1)).toEqual(["library/linker.md"]);
  });

  it("follows the page's own `opens` over Settings", async () => {
    usePrefs.setState({ pageLinksOpen: "tab" });
    const session = { path: PARENT.path } as PageSession;
    const forget = registerPage(session, () => {}, () => {});
    usePageLayouts.setState({ of: new Map([[session, { opens: "right" }]]) });
    try {
      const { child } = await footer();
      fireEvent.click(child);
      expect(state().layout.panes).toHaveLength(2);
      expect(paneTabs(1)).toEqual(["library/child.md"]);
    } finally {
      forget();
      usePageLayouts.setState({ of: new Map() });
    }
  });

  it("opens a tab on a middle click", async () => {
    const { linker } = await footer();
    fireEvent(linker, new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }));
    expect(paneTabs(0)).toEqual(["library/parent.md", "library/linker.md"]);
  });

  it("shows the Open menu on right-click, for a sub-page and a backlink alike", async () => {
    const { child, linker } = await footer();
    for (const link of [child, linker]) {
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
    const second = note("library/second.md", "Second", { parent: "Parent" });
    const reorderChildren = vi.fn(async (_path: string, order: string[]) => ({ meta: { ...PARENT, childrenOrder: order } }));
    await footer();
    act(() => useWorkspace.setState({ client: { ...client, reorderChildren } as unknown as VaultClient, notes: [...NOTES, second] }));
    fireEvent.keyDown(screen.getByRole("button", { name: /Second/ }), { key: "ArrowUp", altKey: true });
    await expect.poll(() => reorderChildren.mock.calls[0]).toEqual([PARENT.path, ["Second", "Child"]]);
    await expect.poll(() => [...document.querySelectorAll("[data-sub-page]")].map((row) => row.textContent?.trim())).toEqual(["Second", "Child"]);
  });
});
