// What a page knows of a project's views and of the parts of Home: which its
// slash menu offers, which of the two a link means, and where it leads.

import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { HOME_PARTS } from "../../home/parts";
import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { derive } from "../store-layout";
import { initialLayout } from "../tabs";
import { projectLinks } from "./project-links";

const TRIP = "projects/trip/_project.md";
const SEED = {
  "library/home.md": "---\ntitle: My Home\nprops:\n  home: true\n---\n",
  "library/a.md": "---\ntitle: Alpha\n---\nA\n",
  "inbox/b.md": "---\ntitle: Look at this\ntype: card\n---\nB\n",
  [TRIP]: "---\ntitle: Trip\ntype: project\n---\n",
  "projects/trip/pages/plan.md": "---\ntitle: Plan\n---\nP\n",
};
const state = () => useWorkspace.getState();
const of = (page: string) => projectLinks(() => page);

beforeEach(async () => {
  localStorage.clear();
  useWorkspace.setState({ ...derive(initialLayout()), notes: [], recent: [], toasts: [], ready: false });
  await state().connect({ client: new MemoryVault(SEED) });
});
afterEach(cleanup);

describe("what the slash menu is offered", () => {
  it("has the parts of Home on the page that is Home, the views of its project on a project's page, and nothing elsewhere", () => {
    const home = of("library/home.md").projectViews();
    expect(home.map((view) => view.label)).toEqual(HOME_PARTS.map((part) => part.label));
    expect(home.every((view) => view.home)).toBe(true);
    expect(home[0]!.value).toBe("#view:Quick note");
    const plan = of("projects/trip/pages/plan.md").projectViews();
    expect(plan.map((view) => view.value)).toContain("Trip#view:Board");
    expect(plan.some((view) => view.home)).toBe(false);
    expect(of("library/a.md").projectViews()).toEqual([]);
  });
});

describe("what `![[#view:…]]` means", () => {
  it("is a part of Home on its page and on a page in no project", () => {
    for (const page of ["library/home.md", "library/a.md"]) {
      expect(of(page).isHomePart("", "Today")).toBe(true);
      expect(of(page).isHomePart("", "today")).toBe(true);
      expect(of(page).isHomePart("", "Something else")).toBe(false);
    }
  });

  it("is the project's own view first in a project, and always where the link names one", async () => {
    const plan = of("projects/trip/pages/plan.md");
    // "Tasks" and "Pages" are tabs a project has; "Today" it has not.
    expect(plan.isHomePart("", "Pages")).toBe(false);
    expect(plan.isHomePart("", "Today")).toBe(true);
    expect(plan.isHomePart("Trip", "Today")).toBe(false);
    // A view that somebody called so.
    const { client, noteChanged } = state();
    noteChanged((await client!.updateProps(TRIP, { overview: [JSON.stringify({ name: "Today", type: "table", scope: "project" })] })).meta);
    expect(of("projects/trip/pages/plan.md").isHomePart("", "Today")).toBe(false);
  });

  it("opens Home for a part of it, and the project for a view of it", () => {
    state().openPath("library/a.md");
    of("library/a.md").openProjectView("", "Today");
    expect(state().place).toEqual({ view: "page", path: "library/home.md" });
    of("projects/trip/pages/plan.md").openProjectView("", "Board");
    expect(state().place.path).toBe(TRIP);
  });
});

describe("the block in the page", () => {
  const draw = async (page: string, target: string, name: string) => {
    const host = document.body.appendChild(document.createElement("div"));
    let away = () => {};
    await act(async () => void (away = of(page).mountProjectView(host, target, name)));
    return { host, away: () => act(async () => (away(), host.remove())) };
  };

  it("draws the part itself, as Home has it", async () => {
    const { host, away } = await draw("library/home.md", "", "Inbox");
    expect(await screen.findByText("Look at this", undefined, { timeout: 5000 })).toBeTruthy();
    expect(host.querySelector('.kasten-home-part [data-section="inbox"]')).toBeTruthy();
    await away();
  });

  it("says that there is none of that name outside a project", async () => {
    const { host, away } = await draw("library/a.md", "", "Board");
    await expect.poll(() => host.textContent, { timeout: 5000 }).toBe("This page is in no project, so there is no “Board” to show.");
    await away();
  });
});
