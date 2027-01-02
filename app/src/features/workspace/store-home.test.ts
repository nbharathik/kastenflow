// Home as a page of the person's own, where the app goes Home: with the vault's
// first list of pages, by a click, as the last tab closes, and after the trash.

import { beforeEach, describe, expect, it } from "vitest";

import { usePeek } from "../peek/store";
import { MemoryVault } from "./preview/memory-vault";
import { usePrefs } from "./prefs";
import { useWorkspace } from "./store";
import { derive } from "./store-layout";
import { initialLayout } from "./tabs";
import { loosePages } from "./tree";

const SEED = {
  "library/home.md": "---\nid: own\ntitle: My Home\nprops:\n  home: true\n---\n![[#view:Today]]\n",
  "library/sub.md": "---\ntitle: Under Home\nparent: own\n---\nS\n",
  "library/a.md": "---\ntitle: Alpha\n---\nA\n",
  "library/b.md": "---\ntitle: Beta\n---\nB\n",
};

const state = () => useWorkspace.getState();
const tabs = (pane = 0) => state().layout.panes[pane]!.tabs.map((t) => t.place.path ?? t.place.view);
const OWN = { view: "page", path: "library/home.md" };
let vault: MemoryVault;

beforeEach(async () => {
  localStorage.clear();
  usePrefs.setState({ newTabs: false, peekMode: "full", rightReplaces: false });
  usePeek.setState({ peek: null });
  useWorkspace.setState({ ...derive(initialLayout()), notes: [], stack: [], stackOpen: false, recent: [], toasts: [], ready: false });
  vault = new MemoryVault(SEED);
  await state().connect({ client: vault });
});

describe("a vault with a Home of its own", () => {
  it("opens at it, goes to it, and comes back to it with Back", () => {
    expect(state().place).toEqual(OWN);
    state().openPath("library/a.md");
    state().go({ view: "home" });
    expect(state().place).toEqual(OWN);
    state().goBack();
    expect(state().place.path).toBe("library/a.md");
    state().goBack();
    expect(state().place).toEqual(OWN);
    expect(tabs()).toEqual(["library/home.md"]);
  });

  it("has it in a new tab, a second pane and a tab that closed", () => {
    state().openTab({ view: "home" });
    expect(state().place).toEqual(OWN);
    state().splitRight({ view: "home" });
    expect(tabs(1)).toEqual(["library/home.md"]);
    state().closePane(state().layout.panes[1]!.id);
    state().openPath("library/a.md", "tab");
    state().closeTab(state().layout.panes[0]!.id, state().layout.panes[0]!.tabs[0]!.id);
    expect(tabs()).toEqual(["library/a.md"]);
    state().reopenTab();
    expect(tabs()).toContain("library/home.md");
  });

  it("shows it as the last tab closes, and does not close it itself", () => {
    state().openPath("library/a.md");
    state().closeTab();
    expect(tabs()).toEqual(["library/home.md"]);
    const before = state().layout;
    state().closeTab();
    expect(state().layout).toBe(before);
  });

  it("is left and gone back to as a view is, where pages open in tabs of their own", () => {
    usePrefs.getState().set({ newTabs: true });
    state().openPath("library/a.md");
    expect(tabs()).toEqual(["library/home.md", "library/a.md"]);
    state().go({ view: "home" }, "here");
    expect(tabs()).toEqual(["library/home.md", "library/a.md"]);
    expect(state().place).toEqual(OWN);
  });

  it("is not one of the pages opened lately, nor of the pages in the sidebar, whose place its sub-pages take", () => {
    state().openPath("library/a.md");
    state().go({ view: "home" });
    expect(state().recent).toEqual(["library/a.md"]);
    expect(loosePages(state().notes).map((n) => n.title)).toEqual(["Alpha", "Beta", "Under Home"]);
  });

  it("leaves the usual Home as it goes to the trash, and comes back with Undo", async () => {
    state().openPath("library/a.md", "tab");
    await state().trash("library/home.md");
    expect(tabs()).toEqual(["home", "library/a.md"]);
    state().go({ view: "home" });
    expect(state().place).toEqual({ view: "home" });
    await state().toasts.at(-1)!.action!.run();
    expect(state().place).toEqual(OWN);
    expect(loosePages(state().notes).map((n) => n.title)).not.toContain("My Home");
  });

  it("gives way where another page is put in its place, in the sidebar too", async () => {
    const other = await vault.updateProps("library/b.md", { home: true });
    const was = await vault.updateProps("library/home.md", { home: null });
    state().noteChanged(other.meta);
    state().noteChanged(was.meta);
    state().go({ view: "home" });
    expect(state().place.path).toBe("library/b.md");
    expect(loosePages(state().notes).map((n) => n.title)).toEqual(["Alpha", "My Home"]);
  });
});

describe("a vault with the usual Home", () => {
  it("takes up a page that another computer made Home, where Home is open and nowhere else", async () => {
    const plain = new MemoryVault({ "library/a.md": SEED["library/a.md"], "library/b.md": SEED["library/b.md"] });
    useWorkspace.setState({ ...derive(initialLayout()), notes: [], ready: false });
    await state().connect({ client: plain });
    expect(state().place).toEqual({ view: "home" });
    state().openPath("library/a.md", "tab");
    state().noteChanged((await plain.updateProps("library/b.md", { home: true })).meta);
    expect(tabs()).toEqual(["library/b.md", "library/a.md"]);
    expect(state().place.path).toBe("library/a.md");
  });
});
