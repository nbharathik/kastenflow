// Pages picked in the sidebar, from anywhere, go together: into a page, to
// a project or to the trash. Shift+click picks a run of rows, and Escape
// ends picking.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../../features/workspace/preview/memory-vault";
import { useWorkspace } from "../../features/workspace/store";
import { derive } from "../../features/workspace/store-layout";
import { initialLayout } from "../../features/workspace/tabs";
import { useShell } from "../../lib/store";
import { AppShell } from "../AppShell";
import { choose, click, key, row, unfold } from "./test-tree";
import { forgetTree } from "./tree-state";
import { fetchPutOff } from "../../lib/later";

// Fetched while the window rests; here at once, so that a press shows what it opens.
beforeAll(fetchPutOff);

const SEED = {
  "library/alpha.md": "---\nid: 01K5Y2WE1C0MEPAGE00000000A\ntitle: Alpha\n---\nA.\n",
  "library/beta.md": "---\nid: 01K5Y2WE1C0MEPAGE00000000B\ntitle: Beta\n---\nB.\n",
  "library/gamma.md": "---\nid: 01K5Y2WE1C0MEPAGE00000000C\ntitle: Gamma\n---\nC.\n",
  "projects/demo/_project.md": "---\ntitle: Demo project\ntype: project\n---\n",
  "projects/demo/pages/roadmap.md": "---\nid: 01K5Y2WE1C0MEPAGE00000000R\ntitle: Roadmap\n---\nR.\n",
};

let vault: MemoryVault;

async function open() {
  render(<AppShell connect={async () => ({ client: vault })} />);
  await screen.findByRole("treeitem", { name: "Alpha" });
}

const bar = () => screen.getByRole("toolbar", { name: "Picked pages" });
const picked = () => [...document.querySelectorAll<HTMLElement>('[role="tree"] [aria-selected="true"]')].map((el) => el.getAttribute("aria-label"));
const press = (name: string | RegExp) => act(async () => void fireEvent.click(within(bar()).getByRole("button", { name })));
const undo = () => act(async () => void fireEvent.click(screen.getByRole("button", { name: "Undo" })));
const paths = async () => (await vault.list()).map((n) => n.path);

// The bar loads with the first pick; its load time is not what these tests are about.
beforeAll(async () => void (await import("./PickedBar")));
beforeEach(() => {
  localStorage.clear();
  vault = new MemoryVault(SEED);
  forgetTree();
  useWorkspace.setState({ client: null, ready: false, notes: [], ...derive(initialLayout()), recent: [], toasts: [] });
  useShell.setState({ sidebarOpen: true, focusMode: false, paletteOpen: false, panels: [] });
});
afterEach(cleanup);

describe("picking pages in the sidebar", () => {
  it("takes pages from a project and from Pages to the trash together, and back", async () => {
    await open();
    await choose("Alpha", /^Select/);
    expect(bar().textContent).toContain("1 page");
    // A click on another row picks it rather than opening it.
    await unfold("Demo project");
    await click("Roadmap");
    expect(bar().textContent).toContain("2 pages");
    expect(useWorkspace.getState().place.view).toBe("home");

    await press(/^Move to Trash/);
    await waitFor(async () => {
      expect(await paths()).not.toContain("library/alpha.md");
      expect(await paths()).not.toContain("projects/demo/pages/roadmap.md");
    });
    expect(screen.queryByRole("toolbar", { name: "Picked pages" })).toBeNull();
    await undo();
    await waitFor(async () => expect(await paths()).toEqual(expect.arrayContaining(["library/alpha.md", "projects/demo/pages/roadmap.md"])));
    expect((await vault.read("library/alpha.md")).text).toBe(SEED["library/alpha.md"]);
  });

  it("calls a project a project, in the bar, the question and the notice", async () => {
    await open();
    await choose("Demo project", /^Select/);
    expect(bar().textContent).toContain("1 project");
    await click("Alpha");
    expect(bar().textContent).toContain("1 project and 1 page");
    await press(/^Move to Trash/);
    const ask = screen.getByRole("alertdialog", { name: "Move 1 project and 1 page to the trash?" });
    await act(async () => void fireEvent.click(within(ask).getByRole("button", { name: "Move to Trash" })));
    expect(await screen.findByText("Moved 1 project and 1 page, with everything in the project, to the trash")).toBeTruthy();
    await undo();
    await waitFor(async () => expect((await paths()).sort()).toEqual(Object.keys(SEED).sort()));
  });

  const moveTo = async (place: string) => {
    await press(/^Move to a page or project/);
    const places = within(within(bar()).getByRole("dialog", { name: "Move to" })).getAllByRole("option");
    await act(async () => fireEvent.click(places.find((option) => option.textContent!.startsWith(place))!));
  };
  const at = async (title: string) => (await vault.list()).find((n) => n.title === title)!;

  it("moves them inside another page, which is a project from then on, and back", async () => {
    await open();
    await choose("Alpha", /^Select/);
    await unfold("Demo project");
    await click("Roadmap");
    await moveTo("Gamma");
    await waitFor(async () => expect([(await at("Alpha")).path, (await at("Roadmap")).path]).toEqual(["projects/gamma/pages/alpha.md", "projects/gamma/pages/roadmap.md"]));
    expect(await at("Gamma")).toMatchObject({ path: "projects/gamma/_project.md", kind: "project" });
    await undo();
    // The page that took them is a page again too.
    await waitFor(async () => expect((await paths()).sort()).toEqual(Object.keys(SEED).sort()));
    expect((await vault.read("library/gamma.md")).text).toBe(SEED["library/gamma.md"]);
  });

  it("leaves the page that took them a project where more was put in it since", async () => {
    await open();
    await choose("Alpha", /^Select/);
    await click("Beta");
    await moveTo("Gamma");
    await waitFor(async () => expect((await at("Beta")).path).toBe("projects/gamma/pages/beta.md"));
    await act(async () => void (await useWorkspace.getState().create({ kind: "page", title: "Delta", project: "gamma" }, false)));
    await undo();
    await waitFor(async () => expect([(await at("Alpha")).path, (await at("Beta")).path]).toEqual(["library/alpha.md", "library/beta.md"]));
    expect([(await at("Gamma")).path, (await at("Delta")).path]).toEqual(["projects/gamma/_project.md", "projects/gamma/pages/delta.md"]);
  });

  it("moves pages and a project into a project, and out of it to the top", async () => {
    vault = new MemoryVault({ ...SEED, "projects/garden/_project.md": "---\nid: 01K5Y2WE1C0MEPAGE00000000G\ntitle: Garden\ntype: project\n---\n" });
    await open();
    await choose("Garden", /^Select/);
    await click("Alpha");
    await moveTo("Demo project");
    await waitFor(async () => expect([(await at("Alpha")).project, (await at("Garden")).project]).toEqual(["demo", "garden"]));
    const demo = (await at("Demo project")).id;
    await waitFor(async () => expect((await at("Garden")).parent).toBe(demo));
    await unfold("Demo project");
    await choose("Garden", /^Select/);
    await click("Alpha");
    await moveTo("Pages");
    await waitFor(async () => expect([(await at("Alpha")).path, (await at("Garden")).parent]).toEqual(["library/alpha.md", null]));
  });

  it("picks a run of rows with Shift+click, tags them at once, and takes the tag away again", async () => {
    await open();
    await choose("Alpha", /^Select/);
    await click("Gamma", undefined, { shiftKey: true });
    expect(picked()).toEqual(["Alpha", "Beta", "Gamma"]);
    await key("t");
    const picker = within(bar()).getByRole("dialog", { name: "Tag" });
    fireEvent.change(within(picker).getByRole("textbox"), { target: { value: "summer" } });
    await act(async () => fireEvent.click(within(picker).getByText("Add #summer")));
    const tagged = async () => (await vault.list()).filter((n) => n.tags.includes("summer")).map((n) => n.title).sort();
    await waitFor(async () => expect(await tagged()).toEqual(["Alpha", "Beta", "Gamma"]));
    await undo();
    await waitFor(async () => expect(await tagged()).toEqual([]));
    expect((await vault.read("library/beta.md")).text).toBe(SEED["library/beta.md"]);
  });

  it("ends picking with Escape, and clicks open pages again", async () => {
    await open();
    await choose("Alpha", /^Select/);
    await key("Escape");
    expect(picked()).toEqual([]);
    await click("Beta");
    await waitFor(() => expect(useWorkspace.getState().place.path).toBe("library/beta.md"));
    expect(row("Beta").getAttribute("aria-current")).toBe("page");
  });
});
