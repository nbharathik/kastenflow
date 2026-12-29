// Tabs, the side stack, recent pages, favourites, pins, the projects' order
// and tab sets belong to one vault: opening another leaves them alone.

import { beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "./preview/memory-vault";
import { usePrefs } from "./prefs";
import { useWorkspace } from "./store";
import { derive } from "./store-layout";
import { focusedPane, initialLayout } from "./tabs";

const note = (id: string, title: string) => `---\nid: ${id}\ntitle: ${title}\n---\n${title}.\n`;
/** The vault in `folder`. */
const vault = (folder: string, seed: Record<string, string>) => Object.assign(new MemoryVault(seed), { label: folder });
const HOME = { "library/a.md": note("01A", "A"), "library/b.md": note("01B", "B"), "projects/trip/_project.md": "---\nid: 01T\ntitle: Trip\ntype: project\n---\n" };
const WORK = { "library/w.md": note("01W", "W"), "library/welcome.md": note("01X", "Welcome to KastenFlow") };

const state = () => useWorkspace.getState();
const prefs = () => usePrefs.getState();
const open = () => state().layout.panes.map((p) => p.tabs.map((t) => t.place.path ?? t.place.view));
const connect = async (client: MemoryVault) => {
  await state().connect({ client });
  // The lists of boards, decks and diagrams arrive after the window is ready, and close tabs of files that are gone.
  await new Promise((done) => setTimeout(done, 20));
};
/** What a person sees of all this. */
const seen = () => {
  const { favourites, pinnedPages, pinnedProjects, projectOrder, homeProject, tabSets } = prefs();
  return { tabs: open(), stack: state().stack, stackOpen: state().stackOpen, recent: state().recent, favourites, pinnedPages, pinnedProjects, projectOrder, homeProject, sets: tabSets.map((s) => s.name) };
};
const NOTHING = { stack: [], stackOpen: false, favourites: [], pinnedPages: [], pinnedProjects: [], projectOrder: [], homeProject: null, sets: [] };

beforeEach(() => {
  localStorage.clear();
  usePrefs.setState({ favourites: [], pinnedPages: [], pinnedProjects: [], projectOrder: [], homeProject: null, tabSets: [], newTabs: false });
  useWorkspace.setState({ ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [], navigated: false });
});

describe("what the window keeps for each vault", () => {
  it("is as it was after another vault was open, which has its own and opens on its Welcome page", async () => {
    await connect(vault("/home/notes", HOME));
    state().openPath("library/a.md");
    state().openPath("library/b.md", "right");
    state().openInStack("library/a.md");
    prefs().toggleFavourite("library/a.md");
    prefs().togglePinnedPage("library/b.md");
    prefs().togglePinnedProject("trip");
    prefs().set({ projectOrder: ["trip"], homeProject: "trip", tabSets: [{ name: "Reading", tabs: [{ place: { view: "page", path: "library/a.md" }, pinned: false }] }] });
    const before = seen();
    expect(before).toMatchObject({ tabs: [["library/a.md"], ["library/b.md"]], stack: ["library/a.md"], favourites: ["library/a.md"], sets: ["Reading"] });

    useWorkspace.setState({ navigated: false });
    await connect(vault("/work/notes", WORK));
    expect(seen()).toEqual({ ...NOTHING, tabs: [["library/welcome.md"]], recent: ["library/welcome.md"] });
    state().openPath("library/w.md");
    prefs().toggleFavourite("library/w.md");

    await connect(vault("/home/notes", HOME));
    expect(seen()).toEqual(before);
    await connect(vault("/work/notes", WORK));
    expect(seen()).toMatchObject({ tabs: [["library/w.md"]], favourites: ["library/w.md"], recent: ["library/w.md", "library/welcome.md"] });
  });

  it("opens again on a PDF beside a page, and closes only the tab of a PDF that is gone", async () => {
    const client = vault("/home/notes", HOME);
    client.addSampleSource("sources/primer.pdf", async () => new Uint8Array());
    await connect(client);
    state().go({ view: "highlights", path: "sources/primer.pdf" });
    state().openPath("library/a.md", "right");
    state().go({ view: "inbox", path: "triage" }, "tab");
    state().go({ view: "highlights", path: "sources/gone.pdf" }, "tab");
    // The window starts again.
    await connect(vault("/work/notes", WORK));
    await connect(client);
    expect(open()).toEqual([["sources/primer.pdf"], ["library/a.md", "triage", "home"]]);
  });

  it("starts with what an earlier version saved for all vaults: the first one opened takes it, another only what is its own", async () => {
    const page = (path: string) => ({ view: "page", path });
    const tab = { id: "t1", place: page("library/a.md"), back: [{ view: "home" }], forward: [], pinned: true };
    const set = (name: string, id: string, path: string) => ({ name, tabs: [{ place: page(path), pinned: false, id }] });
    localStorage.setItem("kasten.layout", JSON.stringify({ layout: { panes: [{ id: "p1", tabs: [tab], active: "t1" }], focus: "p1", closed: [] }, stack: ["library/b.md"], stackOpen: true }));
    localStorage.setItem("kasten.recent", JSON.stringify(["library/a.md", "library/b.md"]));
    const lists = { favourites: ["library/a.md", "library/w.md"], pinnedPages: ["library/w.md"], pinnedProjects: ["trip"], projectOrder: ["trip"], tabSets: [set("Reading", "01A", "library/a.md"), set("Work", "01W", "library/old-name.md")] };
    localStorage.setItem("kasten.prefs", JSON.stringify({ font: "serif", ...lists }));

    await connect(vault("/first", HOME));
    expect(seen()).toMatchObject({ tabs: [["library/a.md"]], stack: ["library/b.md"], stackOpen: true, recent: ["library/a.md", "library/b.md"], favourites: lists.favourites, sets: ["Reading", "Work"] });
    expect(focusedPane(state().layout).tabs[0]!.pinned).toBe(true);

    // A page of the other vault, and the set found by its page's id, which has another path by now.
    await connect(vault("/second", WORK));
    expect(seen()).toMatchObject({ tabs: [["library/welcome.md"]], stack: [], recent: ["library/welcome.md"], favourites: ["library/w.md"], pinnedPages: ["library/w.md"], sets: ["Work"] });
    prefs().set({ favourites: [], newTabs: true });

    // It is taken once: what was changed since stays, in both. What all shared is left as it was, for a third vault or an earlier version.
    await connect(vault("/first", HOME));
    expect(prefs().favourites).toEqual(lists.favourites);
    await connect(vault("/second", WORK));
    expect(prefs().favourites).toEqual([]);
    expect(JSON.parse(localStorage.getItem("kasten.prefs")!)).toMatchObject({ ...lists, newTabs: true });
  });

  it("stays behind the place someone went to while the vault was opening", async () => {
    await connect(vault("/slow", HOME));
    state().openPath("library/a.md");
    await connect(vault("/other", WORK));
    useWorkspace.setState({ ...derive(initialLayout()), navigated: false });
    state().go({ view: "tasks" });
    await connect(vault("/slow", HOME));
    expect(state().place).toEqual({ view: "tasks" });
    state().goBack();
    expect(state().place.path).toBe("library/a.md");
  });
});
