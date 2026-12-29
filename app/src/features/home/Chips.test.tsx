// Home's thin rows: favourites and projects, with a few chips and a "+N" for the rest.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useShell } from "../../lib/store";
import type { ProjectSummary } from "../../lib/vault/project-types";
import type { NoteMeta, VaultClient } from "../../lib/vault/types";
import { OpenMenuHost } from "../../shell/open-menu";
import { summary } from "../projects/hub/test-support";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { Favourites } from "./Favourites";
import { ProjectRows } from "./ProjectRows";

const note = (path: string, title: string, over: Partial<NoteMeta> = {}): NoteMeta => ({
  path,
  id: null,
  title,
  kind: "page",
  icon: null,
  cover: null,
  parent: null,
  project: null,
  tags: [],
  modified: 1,
  created: null,
  updated: null,
  excerpt: "",
  words: 0,
  props: {},
  locked: false,
  ...over,
});
const project = (folder: string, title: string, over: Partial<NoteMeta> = {}): NoteMeta => note(`projects/${folder}/_project.md`, title, { kind: "project", project: folder, id: folder, ...over });

beforeEach(() => {
  localStorage.clear();
  usePrefs.setState({ favourites: [], projectOrder: [], pinnedProjects: [], newTabs: false });
  useShell.setState({ namingProject: false });
  useWorkspace.setState({ client: null, notes: [], ready: true, ...derive(initialLayout()), stack: [], stackOpen: false });
});
afterEach(cleanup);

describe("Home's favourites", () => {
  it("draw nothing until there is one, and skip a favourite that is gone", () => {
    useWorkspace.setState({ notes: [note("library/a.md", "Alpha")] });
    usePrefs.setState({ favourites: ["library/missing.md"] });
    const view = render(<Favourites />);
    expect(view.container.textContent).toBe("");
    act(() => usePrefs.setState({ favourites: ["library/missing.md", "library/a.md"] }));
    expect(within(screen.getByRole("group", { name: "Favourites" })).getAllByRole("button").map((b) => b.textContent)).toEqual(["Alpha"]);
  });

  it("keep their place while the vault is read, when there are starred notes to come", () => {
    useWorkspace.setState({ notes: [], ready: false });
    usePrefs.setState({ favourites: ["library/a.md"] });
    const view = render(<Favourites />);
    expect(view.container.querySelectorAll(".kasten-home-bone")).toHaveLength(2);
    act(() => usePrefs.setState({ favourites: [] }));
    expect(view.container.textContent).toBe("");
    expect(view.container.querySelectorAll(".kasten-home-bone")).toHaveLength(0);
  });

  it("show seven and put the rest behind +N, which opens them", () => {
    const notes = Array.from({ length: 10 }, (_, i) => note(`library/n${i}.md`, `Note ${i}`));
    useWorkspace.setState({ notes });
    usePrefs.setState({ favourites: notes.map((n) => n.path) });
    render(<Favourites />);
    const row = screen.getByRole("group", { name: "Favourites" });
    expect(within(row).getAllByRole("button").map((b) => b.textContent)).toEqual(["Note 0", "Note 1", "Note 2", "Note 3", "Note 4", "Note 5", "Note 6", "+3"]);
    fireEvent.click(within(row).getByRole("button", { name: "More favourites" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Note 8/ }));
    expect(useWorkspace.getState().place).toEqual({ view: "page", path: "library/n8.md" });
  });

  it("open a note on a click, in a tab with Ctrl, and give it the Open menu", () => {
    useWorkspace.setState({ notes: [note("library/a.md", "Alpha")] });
    usePrefs.setState({ favourites: ["library/a.md"] });
    render(
      <>
        <Favourites />
        <OpenMenuHost />
      </>,
    );
    const chip = screen.getByRole("button", { name: /Alpha/ });
    fireEvent.click(chip, { ctrlKey: true });
    expect(useWorkspace.getState().layout.panes[0]!.tabs.map((t) => t.place.view)).toEqual(["home", "page"]);
    fireEvent.contextMenu(chip);
    expect(screen.getByRole("menu", { name: "Open" })).toBeTruthy();
  });
});

describe("Home's projects", () => {
  const withProjects = (list: ProjectSummary[], notes: NoteMeta[] = []) => useWorkspace.setState({ notes, client: { label: "v", projectSummaries: async () => list } as unknown as VaultClient });
  const names = () => within(screen.getByRole("list")).getAllByRole("listitem").map((li) => li.textContent);

  it("are a row each, which opens the project, with a link to all of them, in a tab with Ctrl", async () => {
    withProjects([summary("trip", { title: "Trip" })], [project("trip", "Trip")]);
    render(<ProjectRows />);
    fireEvent.click(await screen.findByRole("button", { name: /^Trip/ }));
    expect(useWorkspace.getState().place).toEqual({ view: "page", path: "projects/trip/_project.md" });
    fireEvent.click(screen.getByRole("button", { name: "All projects" }), { ctrlKey: true });
    expect(useWorkspace.getState().layout.panes[0]!.tabs.map((t) => t.place.view)).toEqual(["page", "projects"]);
  });

  it("draw nothing while there is no project", async () => {
    withProjects([]);
    const view = render(<ProjectRows />);
    await act(async () => {});
    expect(view.container.textContent).toBe("");
  });

  it("put the pinned first and then the one changed most recently, five at most, and leave out what is done or on hold", async () => {
    const stamp = (folder: string, modified: number, extra: Partial<ProjectSummary> = {}) => summary(folder, { title: folder, latest: { modified, path: "p", title: "t", kind: "page" }, ...extra });
    usePrefs.setState({ pinnedProjects: ["trip", "novel"] });
    withProjects([stamp("trip", 1000), stamp("garden", 5000), stamp("taxes", 9000, { status: "Done" }), stamp("boat", 8000, { status: "Paused" }), stamp("novel", 3000, { status: "Paused" }), ...[1, 2, 3].map((n) => stamp(`more${n}`, 100 * n))]);
    render(<ProjectRows />);
    await screen.findByText("garden");
    expect(names().map((text) => text!.match(/^(garden|trip|novel|more\d)/)?.[0])).toEqual(["novel", "trip", "garden", "more3", "more2"]);
    expect(names()[0]).toContain("Paused");
  });

  it("are there in the first frame the next time, and say when they cannot be read, with a way to try again", async () => {
    withProjects([summary("trip", { title: "Trip" })]);
    const first = render(<ProjectRows />);
    await screen.findByText("Trip");
    first.unmount();
    let fails = true;
    useWorkspace.setState({ client: { label: "v", projectSummaries: async () => (fails ? Promise.reject(new Error("no")) : [summary("trip", { title: "Trip two" })]) } as unknown as VaultClient });
    render(<ProjectRows />);
    expect(screen.getByText("Trip")).toBeTruthy();
    const again = within(await screen.findByRole("alert")).getByRole("button", { name: "Try again" });
    expect(screen.getByText("Trip")).toBeTruthy();
    fails = false;
    fireEvent.click(again);
    expect(await screen.findByText("Trip two")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
