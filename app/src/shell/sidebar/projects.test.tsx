import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { NOTE_DRAG } from "../../features/workspace/drag";
import { usePrefs } from "../../features/workspace/prefs";
import { MemoryVault } from "../../features/workspace/preview/memory-vault";
import { useWorkspace } from "../../features/workspace/store";
import { useShell } from "../../lib/store";
import { ARCHIVED, BETA, dragAt, freshWindow, GAMMA, line, order, place, renderShell, SEED, transfer } from "./test-shell";
import { choose, click, current, key, noRow, press, row, section, unfold } from "./test-tree";

let vault: MemoryVault;

beforeEach(() => {
  freshWindow();
  vault = new MemoryVault(SEED);
});
afterEach(cleanup);

describe("organising projects in the sidebar", () => {
  it("pins a project to the top with a pin on its row, and unpins it", async () => {
    await renderShell(vault);
    expect(order()).toEqual(["alpha", "beta", "gamma"]);
    await choose("Gamma", /Pin to the top/);
    expect(order()).toEqual(["gamma", "alpha", "beta"]);
    expect(usePrefs.getState().pinnedProjects).toEqual(["gamma"]);
    // The keys go on from the row, now at the top.
    expect(current()).toBe("Gamma");
    expect(within(row("Gamma")).getByRole("img", { name: "Pinned" })).toBeTruthy();
    expect(within(row("Alpha")).queryByRole("img", { name: "Pinned" })).toBeNull();
    // Pinned projects keep their arranged order among themselves.
    await choose("Beta", /Pin to the top/);
    expect(order()).toEqual(["beta", "gamma", "alpha"]);
    await choose("Beta", /Unpin/);
    await choose("Gamma", /Unpin/);
    expect(order()).toEqual(["alpha", "beta", "gamma"]);
    expect(within(section("Pages")).queryByRole("img", { name: "Pinned" })).toBeNull();
  });

  it("reorders projects by dragging a row, with one line where it lands, and keeps the order", async () => {
    await renderShell(vault);
    const drag = transfer();
    fireEvent.dragStart(row("Gamma"), { dataTransfer: drag });
    // The row carries its note, as every other does.
    expect(drag.data.get(NOTE_DRAG)).toBe(GAMMA);
    await waitFor(() => expect(row("Gamma").hasAttribute("data-dragging")).toBe(true));
    place(row("Alpha"), 100);
    place(row("Beta"), 128);
    // The lower edge of Beta: just above Gamma itself, so no line.
    dragAt("dragOver", row("Beta"), drag, 154);
    expect(line().hidden).toBe(true);
    // The upper edge of Alpha: the line shows above it.
    expect(dragAt("dragOver", row("Alpha"), drag, 102)).toBe(false);
    expect(line().hidden).toBe(false);
    expect(line().dataset.dropLine).toBe("before");
    await act(async () => void dragAt("drop", row("Alpha"), drag, 102));
    fireEvent.dragEnd(row("Gamma"));

    expect(order()).toEqual(["gamma", "alpha", "beta"]);
    // The others are still listed by title, so one made later finds its place among them.
    expect(JSON.parse(localStorage.getItem("kasten.window:Browser preview")!).projectOrder).toEqual(["gamma"]);
    expect(line().hidden).toBe(true);
    expect(row("Gamma").hasAttribute("data-dragging")).toBe(false);

    // Drawn again from scratch, the list keeps that order.
    cleanup();
    await renderShell(vault);
    expect(order()).toEqual(["gamma", "alpha", "beta"]);
  });

  it("keeps a drag within the pinned or unpinned group", async () => {
    usePrefs.setState({ pinnedProjects: ["gamma"] });
    await renderShell(vault);
    expect(order()).toEqual(["gamma", "alpha", "beta"]);
    // Beta dropped above the pinned Gamma lands first among the unpinned.
    const drag = transfer();
    fireEvent.dragStart(row("Beta"), { dataTransfer: drag });
    place(row("Gamma"), 100);
    await act(async () => void dragAt("drop", row("Gamma"), drag, 102));
    expect(order()).toEqual(["gamma", "beta", "alpha"]);
  });

  it("puts a project inside another by dropping it on the middle of its row, with Undo, and out again between two rows", async () => {
    vault = new MemoryVault({ ...SEED, "library/ideas.md": "---\nid: IDEAS\ntitle: Ideas\n---\n" });
    await renderShell(vault);
    expect(order()).toEqual(["alpha", "beta", "gamma", "library/ideas.md"]);
    const holder = async () => (await vault.read(GAMMA)).meta.parent ?? null;
    const drag = transfer();
    fireEvent.dragStart(row("Gamma"), { dataTransfer: drag });
    place(row("Alpha"), 100);
    expect(dragAt("dragOver", row("Alpha"), drag, 114)).toBe(false);
    expect(row("Alpha").hasAttribute("data-drop-into")).toBe(true);
    expect(line().hidden).toBe(true);
    await act(async () => void dragAt("drop", row("Alpha"), drag, 114));
    await waitFor(() => expect(order()).toEqual(["alpha", "beta", "library/ideas.md"]));
    expect(await holder()).toBeTruthy();
    // Nothing moved on the disk: the project's page names what it is in.
    expect((await vault.list()).map((n) => n.path)).toContain(GAMMA);
    const notice = useWorkspace.getState().toasts.find((t) => t.text === "Put “Gamma” in “Alpha”")!;
    await act(async () => notice.action!.run());
    await waitFor(() => expect(order()).toEqual(["alpha", "beta", "gamma", "library/ideas.md"]));

    // In a loose page, which makes that a project, and out again to the place its line shows.
    const into = transfer();
    fireEvent.dragStart(row("Gamma"), { dataTransfer: into });
    place(row("Ideas"), 200);
    await act(async () => void dragAt("drop", row("Ideas"), into, 214));
    await waitFor(() => expect(order()).toEqual(["alpha", "beta", "ideas"]));
    await unfold("Ideas");
    const out = transfer();
    fireEvent.dragStart(row("Gamma"), { dataTransfer: out });
    place(row("Beta"), 128);
    await act(async () => void dragAt("drop", row("Beta"), out, 130));
    await waitFor(() => expect(order()).toEqual(["alpha", "gamma", "beta", "ideas"]));
    expect(await holder()).toBeNull();
  });

  it("moves a page dragged onto another project into its pages, and onto Pages back out", async () => {
    await renderShell(vault);
    await unfold("Beta");
    const page = transfer();
    fireEvent.dragStart(row("Plan"), { dataTransfer: page });
    // Its own project has it already; another one takes it, lit up, with no insertion line.
    expect(dragAt("dragOver", row("Beta"), page, 0)).toBe(true);
    expect(dragAt("dragOver", row("Alpha"), page, 0)).toBe(false);
    expect(page.dropEffect).toBe("move");
    expect(row("Alpha").hasAttribute("data-drop-into")).toBe(true);
    expect(line().hidden).toBe(true);
    await act(async () => void dragAt("drop", row("Alpha"), page, 0));
    expect(row("Alpha").hasAttribute("data-drop-into")).toBe(false);
    await waitFor(async () => expect((await vault.list()).find((n) => n.title === "Plan")?.path).toBe("projects/alpha/pages/plan.md"));
    expect(useWorkspace.getState().toasts.map((t) => t.text)).toContain("Moved “Plan” to Alpha");
    await waitFor(() => expect(row("Alpha").hasAttribute("aria-expanded")).toBe(true));
    await unfold("Alpha");

    // Onto Pages: out of the project, into the library.
    const back = transfer();
    fireEvent.dragStart(row("Plan"), { dataTransfer: back });
    expect(dragAt("dragOver", section("Pages"), back, 0)).toBe(false);
    expect(section("Pages").hasAttribute("data-drop-into")).toBe(true);
    await act(async () => void dragAt("drop", section("Pages"), back, 0));
    await waitFor(async () => expect((await vault.list()).find((n) => n.title === "Plan")?.path).toBe("library/plan.md"));
    await waitFor(() => expect(row("Plan").getAttribute("aria-level")).toBe("2"));
    expect(section("Pages").hasAttribute("data-drop-into")).toBe(false);
  });

  it("leaves whiteboards where they are", async () => {
    await renderShell(vault);
    // Only notes that live in a project's pages or cards, and projects, move in.
    const board = transfer();
    board.setData(NOTE_DRAG, "library/plan.canvas");
    await act(async () => void dragAt("drop", row("Alpha"), board, 0));
    expect(useWorkspace.getState().toasts).toEqual([]);
  });

  it("moves a project up and down from its menu and with Alt+↑ and Alt+↓, within the list's ends", async () => {
    await renderShell(vault);
    await choose("Alpha", /Move down/);
    expect(order()).toEqual(["beta", "alpha", "gamma"]);
    await key("ArrowDown", { altKey: true });
    await key("ArrowDown", { altKey: true });
    expect(order()).toEqual(["beta", "gamma", "alpha"]);
    expect(current()).toBe("Alpha");
    await key("ArrowUp", { altKey: true });
    expect(order()).toEqual(["beta", "alpha", "gamma"]);
    // Without Alt, arrows do not move anything.
    await key("ArrowUp");
    expect(order()).toEqual(["beta", "alpha", "gamma"]);
    await press("Beta", "More for Beta");
    expect(screen.queryByRole("menuitem", { name: /Move up/ })).toBeNull();
    expect(screen.getByRole("menuitem", { name: /Move down/ })).toBeTruthy();
  });
});

describe("archiving projects in the sidebar", () => {
  it("archives a project into “Archived”, writing archived: true, and Undo brings it back to its place", async () => {
    usePrefs.setState({ projectOrder: ["gamma", "beta", "alpha"] });
    await renderShell(vault);
    await choose("Beta", /Archive project/);
    expect(order()).toEqual(["gamma", "alpha"]);
    const file = await vault.read("projects/beta/_project.md");
    expect(file.text).toBe("---\ntitle: Beta\ntype: project\nprops:\n  archived: true\n---\nSecond.\n");
    expect(file.meta.props.archived).toBe(true);
    // Nothing moved or went away.
    expect((await vault.list()).map((n) => n.path)).toContain("projects/beta/pages/plan.md");
    expect(row("Archived (1)").getAttribute("aria-expanded")).toBe("false");
    expect(noRow("Beta")).toBe(true);

    expect(await screen.findByText("Archived “Beta”")).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Undo" })));
    expect((await vault.read("projects/beta/_project.md")).text).toBe(BETA);
    expect(order()).toEqual(["gamma", "beta", "alpha"]);
    expect(noRow(/^Archived/)).toBe(true);
  });

  it("lists archived projects folded at the end, each with Unarchive", async () => {
    vault = new MemoryVault(ARCHIVED);
    await renderShell(vault);
    expect(order()).toEqual(["alpha", "beta"]);
    expect(noRow("Gamma")).toBe(true);
    await click("Archived (1)");
    expect(row("Archived (1)").getAttribute("aria-expanded")).toBe("true");
    await choose("Gamma", /Unarchive/);
    expect(order()).toEqual(["alpha", "beta", "gamma"]);
    expect((await vault.read(GAMMA)).text).toBe(SEED[GAMMA]);
    expect(await screen.findByText("“Gamma” is no longer archived")).toBeTruthy();
  });

  it("asks with M where to move a project, and says that an archived one stays", async () => {
    vault = new MemoryVault(ARCHIVED);
    await renderShell(vault);
    await click("Archived (1)");
    await key("ArrowDown");
    expect(current()).toBe("Gamma");
    await key("m");
    expect(useShell.getState().moving).toBeNull();
    expect(screen.getByText("“Gamma” stays where it is")).toBeTruthy();
    await key("ArrowUp");
    await key("ArrowUp");
    expect(current()).toBe("Beta");
    await key("m");
    expect(useShell.getState().moving).toBe("projects/beta/_project.md");
    act(() => useShell.getState().setMoving(null));
  });
});
