// A page that holds pages from before projects and pages were one has a
// project's row of tabs, and becomes the project as one of them is used:
// only looking at it changes no file.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { derive } from "../../workspace/store-layout";
import { initialLayout } from "../../workspace/tabs";
import { readOverview } from "../overview/overview";
import { ProjectOverview } from "../overview/ProjectOverview";
import { ProjectTabs } from "./ProjectTabs";

const TRIP = "library/trip.md";
const PROJECT = "projects/trip/_project.md";
const SEED: Record<string, string> = {
  [TRIP]: "---\nid: T\ntitle: Trip\n---\nBy train.\n",
  "library/packing.md": "---\nid: P\ntitle: Packing\nparent: T\n---\nSocks.\n",
};

let vault: MemoryVault;
const ws = () => useWorkspace.getState();
const trip = () => ws().notes.find((n) => n.id === "T")!;
const files = async () => Object.fromEntries(await Promise.all((await vault.list()).map(async ({ path }) => [path, (await vault.read(path)).text])));
const tab = (name: string) => screen.getByRole("tab", { name });
const press = (el: HTMLElement) => act(async () => void fireEvent.click(el));

/** The row over the page, wherever that is by now. */
function Row() {
  const page = useWorkspace((s) => s.notes.find((n) => n.id === "T")!);
  return <ProjectTabs project={page} current="page" />;
}

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault(SEED);
  useWorkspace.setState({ client: null, ready: false, notes: [], ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  await ws().connect({ client: vault });
  ws().openPath(TRIP);
  render(<Row />);
});
afterEach(cleanup);

describe("the tabs of a page with pages in it", () => {
  it("are a project's, and a press makes it the project, whose tab keeps the keyboard", async () => {
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Overview", "Tasks", "Board", "Timeline", "Pages", "Journal"]);
    expect(await files()).toEqual(SEED);
    await press(tab("Tasks"));
    await waitFor(() => expect(ws().place).toEqual({ view: "overview", path: PROJECT }));
    expect(Object.keys(await files()).sort()).toEqual([PROJECT, "projects/trip/pages/packing.md"]);
    // To the person it is the page it was.
    expect(ws().toasts).toEqual([]);
    cleanup();
    render(<ProjectOverview path={PROJECT} />);
    await screen.findByRole("tablist", { name: "Views of Trip" });
    expect(tab("Tasks").getAttribute("aria-selected")).toBe("true");
    await waitFor(() => expect(document.activeElement).toBe(tab("Tasks")));
  });

  it("open its journal", async () => {
    await press(tab("Journal"));
    await waitFor(() => expect(ws().place).toEqual({ view: "journal", path: "projects/trip/journal" }));
  });

  it("say why where the page stays a page, and go nowhere", async () => {
    const why = "This page stays a page: its words could not be read.";
    vi.spyOn(vault, "pageToProject").mockRejectedValue(new Error(why));
    await press(tab("Board"));
    await waitFor(() => expect(ws().toasts.map((t) => t.text)).toEqual([why]));
    expect(ws().place.path).toBe(TRIP);
    expect(await files()).toEqual(SEED);
  });
});

describe("what is made from the row", () => {
  const choose = async (menu: string, entry: string) => {
    fireEvent.click(screen.getByRole("button", { name: menu }));
    await press(await screen.findByRole("menuitem", { name: entry }));
  };

  it("is a page inside it, which makes it a project with its first word", async () => {
    await choose("New in this page", "New page");
    const draft = ws().place.path!;
    expect(trip().path).toBe(TRIP);
    await act(async () => void (await ws().client!.saveBody(draft, "Oslo first.", "draft")));
    expect(trip().path).toBe(PROJECT);
    expect(ws().notes.filter((n) => n.project === "trip")).toHaveLength(3);
  });

  it("is a card or a view of the project it becomes", async () => {
    await choose("New in this page", "New card");
    await waitFor(() => expect(trip().path).toBe(PROJECT));
    await choose("Add view", "Table");
    await waitFor(() => expect(readOverview(trip().props).tables.map((t) => t.name)).toEqual(["Table"]));
  });
});
