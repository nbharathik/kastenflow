// Every page action is in the palette: trash, lock, favourite, copy its
// link, pin its tab or its row, and give it its place in the sidebar, acting
// on the focused pane's page.

import { act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useShell } from "../../../lib/store";
import { draftSpec } from "../drafts";
import { putInside } from "../placing";
import { usePrefs } from "../prefs";
import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { derive } from "../store-layout";
import { activeTab, focusedPane, initialLayout } from "../tabs";
import { COMMANDS } from "./commands";
import { missing } from "./needs";

const PATH = "library/trip.md";
const run = (id: string) => COMMANDS.find((c) => c.id === id)!.run();
const writeText = vi.fn(async (_text: string) => {});

beforeEach(async () => {
  localStorage.clear();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  await useWorkspace.getState().connect({ client: new MemoryVault({ [PATH]: "---\ntitle: Trip\n---\nPack.\n" }) });
  useWorkspace.getState().openPath(PATH);
  usePrefs.setState({ projectOrder: [], pinnedPages: [], pinnedProjects: [] });
});

describe("page commands in the palette", () => {
  it("favourites, copies a link to, pins and trashes the open page", async () => {
    run("favourite-page");
    expect(usePrefs.getState().favourites).toContain(PATH);
    run("favourite-page");
    expect(usePrefs.getState().favourites).not.toContain(PATH);

    await act(async () => run("copy-link"));
    expect(writeText).toHaveBeenCalledWith("[[Trip]]");

    await act(async () => run("copy-markdown"));
    await expect.poll(() => writeText.mock.calls.at(-1)?.[0]).toBe("# Trip\n\nPack.\n");

    run("pin-tab");
    expect(activeTab(focusedPane(useWorkspace.getState().layout)).pinned).toBe(true);

    await act(async () => run("trash-page"));
    await expect.poll(() => useWorkspace.getState().notes.some((n) => n.path === PATH)).toBe(false);
  });

  it("says that a pinned tab stays when it is asked to close", () => {
    useWorkspace.setState(derive(initialLayout()));
    const close = COMMANDS.find((c) => c.id === "close-tab")!;
    expect(missing(close)).toBeNull();
    run("pin-tab");
    // It is offered still, and its answer unpins the tab.
    expect(missing(close)).toBeNull();
    const { tabs } = focusedPane(useWorkspace.getState().layout);
    run("close-tab");
    expect(focusedPane(useWorkspace.getState().layout).tabs).toEqual(tabs);
    expect(useWorkspace.getState().toasts.at(-1)?.text).toBe("This tab is pinned, so it stays");
    run("pin-tab");
  });

  it("locks the open page for agents, and Undo unlocks it", async () => {
    const vault = useWorkspace.getState().client!;
    await act(async () => run("lock-page"));
    await expect.poll(async () => (await vault.read(PATH)).text).toContain("\nlocked: true\n");
    expect(useWorkspace.getState().notes.find((n) => n.path === PATH)?.locked).toBe(true);
    const notice = useWorkspace.getState().toasts.at(-1)!;
    expect(notice.text).toBe("Locked: agents can read this page but not change it");
    await act(async () => notice.action!.run());
    await expect.poll(async () => (await vault.read(PATH)).text).not.toContain("locked");
    expect(useWorkspace.getState().notes.find((n) => n.path === PATH)?.locked).toBe(false);
  });

  it("offers the file manager only in the desktop app", () => {
    const reveal = COMMANDS.find((c) => c.id === "reveal-page")!;
    expect(reveal.when?.()).toBe(false);
  });

  const said = () => useWorkspace.getState().toasts.at(-1)?.text;
  const offered = (id: string) => missing(COMMANDS.find((c) => c.id === id)!) === null;

  it("opens an empty page inside the open page or project, and makes nothing before its first word", async () => {
    await act(async () => useWorkspace.getState().create({ kind: "project", title: "Kiln" }, false));
    const before = useWorkspace.getState().notes.length;
    expect(offered("add-sub-page")).toBe(true);
    run("add-sub-page");
    expect(draftSpec(useWorkspace.getState().place.path)).toMatchObject({ kind: "page", parent: PATH });
    useWorkspace.getState().openPath("projects/kiln/_project.md");
    run("add-sub-page");
    expect(draftSpec(useWorkspace.getState().place.path)).toMatchObject({ kind: "page", project: "kiln" });
    expect(useWorkspace.getState().notes).toHaveLength(before);
  });

  it("gives a page and a project alike their place among those at the top of the sidebar", async () => {
    await act(async () => useWorkspace.getState().create({ kind: "project", title: "Kiln" }, false));
    await act(async () => useWorkspace.getState().create({ kind: "page", title: "Plans" }, false));
    // Kiln, Plans, Trip: a project first, then the pages by title.
    run("move-up");
    expect([said(), usePrefs.getState().projectOrder]).toEqual(["Moved “Trip” up in the sidebar", ["kiln", PATH]]);
    run("move-up");
    run("move-up");
    expect([said(), usePrefs.getState().projectOrder]).toEqual(["“Trip” cannot go further up", [PATH, "kiln"]]);
    useWorkspace.getState().openPath("projects/kiln/_project.md");
    run("move-down");
    expect([said(), usePrefs.getState().projectOrder]).toEqual(["Moved “Kiln” down in the sidebar", [PATH, "library/plans.md", "kiln"]]);
    run("pin-page");
    expect([said(), usePrefs.getState().pinnedProjects]).toEqual(["Pinned to the top of its list in the sidebar", ["kiln"]]);
  });

  it("moves a page in the order of the page it is in once it is inside one", async () => {
    await act(async () => useWorkspace.getState().create({ kind: "project", title: "Kiln" }, false));
    for (const title of ["Glazes", "Tests"]) await act(async () => useWorkspace.getState().create({ kind: "page", title, project: "kiln" }, false));
    useWorkspace.getState().openPath("projects/kiln/pages/tests.md");
    await act(async () => run("move-up"));
    await expect.poll(said).toBe("Moved “Tests” up");
    expect(usePrefs.getState().projectOrder).toEqual([]);
    await act(async () => run("move-up"));
    expect(said()).toBe("“Tests” is already first.");
  });

  it("lets a project be moved into another page, and not an archived one", async () => {
    await act(async () => useWorkspace.getState().create({ kind: "project", title: "Kiln" }, false));
    useWorkspace.getState().openPath("projects/kiln/_project.md");
    expect(offered("move")).toBe(true);
    // A copy of a whole project is another thing, in its menu.
    expect(offered("duplicate")).toBe(false);
    run("move");
    expect(useShell.getState().moving).toBe("projects/kiln/_project.md");
    useShell.getState().setMoving(null);
    await act(async () => void (await putInside("projects/kiln/_project.md", PATH)));
    // The page it went into is a project now.
    expect(useWorkspace.getState().notes.find((n) => n.title === "Trip")?.kind).toBe("project");
    useWorkspace.setState((s) => ({ notes: s.notes.map((n) => (n.title === "Kiln" ? { ...n, props: { archived: true } } : n)) }));
    expect(offered("move")).toBe(false);
  });
});
