// The page of all projects: the ways to look at them, the filter, what is
// shown and in what order, and the empty states. The menu, the keyboard and a
// long list are in ProjectsHubActions.test.tsx, the list in HubList.test.tsx,
// what makes the page one to rely on in page/reliable.test.tsx.

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePrefs } from "../../workspace/prefs";
import { useWorkspace } from "../../workspace/store";
import { DEFAULT_HUB, useHubPrefs } from "./hub-prefs";
import { cardOf, customize, filterField, mountHub, rowTitles, setup, show, titles } from "./hub-test-kit";
import { ProjectsHub } from "./ProjectsHub";
import { garden, NOW, old, photos, taxes, trip } from "./test-support";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("a project's card", () => {
  it("says what the project is about, and leaves out what it does not have", async () => {
    setup([photos, trip]);
    await mountHub();
    expect(within(cardOf("Photo organiser")).getByRole("heading", { name: "Photo organiser" })).toBeTruthy();
    expect(within(cardOf("Photo organiser")).getByText("Sort and back up the library")).toBeTruthy();
    expect(within(cardOf("Trip")).queryByRole("progressbar")).toBeNull();
  });

  it("opens the project from anywhere on it that is not a button, in a tab with Ctrl, and the overview from its menu", async () => {
    setup([photos]);
    await mountHub();
    usePrefs.setState({ projectOverview: "full" });
    fireEvent.click(within(cardOf("Photo organiser")).getByRole("button", { name: "More for Photo organiser" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Project overview" }));
    await waitFor(() => expect(useWorkspace.getState().place).toEqual({ view: "overview", path: "projects/photos/_project.md" }));
    fireEvent.click(cardOf("Photo organiser"), { ctrlKey: true });
    expect(useWorkspace.getState().layout.panes[0]!.tabs.map((t) => t.place.view)).toEqual(["overview", "page"]);
    fireEvent.click(within(cardOf("Photo organiser")).getByText("Sort and back up the library"));
    expect(useWorkspace.getState().place).toEqual({ view: "page", path: "projects/photos/_project.md" });
  });
});

describe("finding projects", () => {
  it("lists active ones first by the sidebar's order and leaves the archived ones out", async () => {
    setup([trip, photos, old]);
    await mountHub();
    expect(titles()).toEqual(["Photo organiser", "Trip"]);
    expect(document.querySelector(".ui-panebar-count")?.textContent).toBe("2");
  });

  it("narrows to a status, and each choice counts what it shows", async () => {
    setup([photos, trip, taxes]);
    await mountHub();
    fireEvent.click(screen.getByRole("button", { name: "Show: All projects" }));
    expect(screen.getAllByRole("menuitemcheckbox").map((i) => i.textContent)).toEqual(["All projects3", "Active1", "Paused1", "Done1", "Overdue to-dos1", "Review due1", "Archived0"]);
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: /^Paused/ }));
    expect(titles()).toEqual(["Trip"]);
    show(/^Done/);
    expect(titles()).toEqual(["Taxes"]);
    show(/^All projects/);
    expect(titles()).toHaveLength(3);
  });

  it("remembers the status and the way to look at them for the vault", async () => {
    setup([photos, trip]);
    await mountHub();
    show(/^Paused/);
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    const saved = JSON.parse(localStorage.getItem("kasten.projects-hub")!) as Record<string, unknown>;
    expect(saved["test-vault"]).toMatchObject({ way: "list", layout: "list", sort: "manual", status: "paused" });
    cleanup();
    useHubPrefs.setState({ vault: "", prefs: { ...DEFAULT_HUB, way: "cards" } });
    await mountHub("Project list");
    expect(rowTitles()).toEqual(["Trip"]);
  });

  it("shows only the archived projects when asked, and brings one back from its menu", async () => {
    const { client } = setup([photos, old]);
    await mountHub();
    show(/^Archived/);
    expect(titles()).toEqual(["Old plans"]);
    fireEvent.click(screen.getByRole("button", { name: "More for Old plans" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Unarchive project" }));
    await waitFor(() => expect(client.updateProps).toHaveBeenCalledWith("projects/old/_project.md", { archived: null }));
  });

  it("filters by the titles and the summaries as you type, and Escape empties the field", async () => {
    setup([photos, trip, garden]);
    await mountHub();
    const field = filterField();
    fireEvent.change(field, { target: { value: "back up" } });
    await waitFor(() => expect(titles()).toEqual(["Photo organiser"]));
    fireEvent.change(field, { target: { value: "gar" } });
    await waitFor(() => expect(titles()).toEqual(["Garden"]));
    fireEvent.keyDown(field, { key: "Escape" });
    expect(field.value).toBe("");
    await waitFor(() => expect(titles()).toHaveLength(3));
    // The next one gives the keys back to the projects.
    field.focus();
    fireEvent.keyDown(field, { key: "Escape" });
    expect(document.activeElement).not.toBe(field);
  });

  it("goes to the filter on / from anywhere that is not a field", async () => {
    setup([photos]);
    await mountHub();
    fireEvent.keyDown(document.body, { key: "/" });
    expect(document.activeElement).toBe(filterField());
    // Typing a slash in the field is typing.
    fireEvent.keyDown(document.activeElement!, { key: "/" });
    expect(document.activeElement).toBe(filterField());
  });

  it("leaves / alone behind an open dialog", async () => {
    setup([photos]);
    await mountHub();
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    document.body.append(dialog);
    expect(fireEvent.keyDown(document.body, { key: "/" })).toBe(true);
    expect(document.activeElement).not.toBe(filterField());
    dialog.remove();
  });

  it("says when nothing matches, and clearing shows everything again", async () => {
    setup([photos, trip]);
    await mountHub();
    fireEvent.change(filterField(), { target: { value: "zzz" } });
    show(/^Done/);
    expect(await screen.findByText("No project matches “zzz” and the filter that is on")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear search and filters" }));
    await waitFor(() => expect(titles()).toHaveLength(2));
    expect(filterField().value).toBe("");
  });

  it("sorts by recent activity, name or overdue to-dos, and the sidebar's order is the default", async () => {
    setup([garden, photos, trip]);
    usePrefs.setState({ pinnedProjects: ["trip"] });
    await mountHub();
    expect(titles()).toEqual(["Trip", "Garden", "Photo organiser"]);
    await customize("Sort by", "Recently active");
    expect(titles()).toEqual(["Photo organiser", "Trip", "Garden"]);
    await customize("Sort by", "Name");
    expect(titles()).toEqual(["Garden", "Photo organiser", "Trip"]);
    await customize("Sort by", "Overdue first");
    expect(titles()[0]).toBe("Photo organiser");
    expect(useHubPrefs.getState().prefs.ways.cards.sort).toBe("overdue");
  });

  it("narrows to overdue to-dos and to what was quiet for long, and offers neither where there is none", async () => {
    setup([photos, trip, garden]);
    await mountHub();
    show(/^Quiet for 30 days/);
    expect(titles()).toEqual(["Garden"]);
    show(/^Overdue to-dos/);
    expect(titles()).toEqual(["Photo organiser"]);
    cleanup();
    setup([trip]);
    await mountHub();
    fireEvent.click(screen.getByRole("button", { name: /^Show:/ }));
    expect(screen.queryByRole("menuitemcheckbox", { name: /^(Overdue|Review due|Quiet)/ })).toBeNull();
  });
});

describe("empty states", () => {
  it("invite the first project", async () => {
    setup([]);
    render(<ProjectsHub />);
    expect(await screen.findByText(/^No projects yet/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Create your first project" }));
    const name = await screen.findByRole("textbox", { name: "Project name" });
    await waitFor(() => expect(document.activeElement).toBe(name));
  });

  it("say when none is archived", async () => {
    setup([photos]);
    await mountHub();
    show(/^Archived/);
    expect(screen.getByText("No project is archived")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show the projects" }));
    expect(titles()).toEqual(["Photo organiser"]);
  });

  it("say why the projects could not be read, and read again on request", async () => {
    const { client } = setup([photos]);
    client.projectSummaries!.mockRejectedValueOnce(new Error("The index is being rebuilt"));
    render(<ProjectsHub />);
    expect(await screen.findByText("The index is being rebuilt")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("group", { name: "Projects as cards" });
    expect(titles()).toEqual(["Photo organiser"]);
  });
});
