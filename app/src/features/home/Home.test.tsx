import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { dayFrom } from "../../lib/dates";
import { useShell } from "../../lib/store";
import { AppShell } from "../../shell/AppShell";
import { journalPath } from "../journal/day-path";
import { usePeek } from "../peek/store";
import { usePrefs } from "../workspace/prefs";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { derive } from "../workspace/store-layout";
import { useWorkspace } from "../workspace/store";
import { initialLayout } from "../workspace/tabs";
import { forgetWorked, workedOn } from "../workspace/worked";

const TEMPLATES = {
  "templates/page.md": '---\ntitle: "{{title}}"\ntype: page\n---\n',
  "templates/travel.md": '---\ntitle: "{{title}}"\ntype: page\n---\n## Itinerary\n',
};

async function home(files: Record<string, string>) {
  const vault = new MemoryVault(files);
  render(<AppShell connect={async () => ({ client: vault })} />);
  await screen.findByRole("navigation", { name: "Sidebar" });
  await act(async () => useWorkspace.getState().go({ view: "home" }));
  return vault;
}

beforeEach(() => {
  localStorage.clear();
  forgetWorked();
  usePrefs.setState({ homeSections: null, homeFilter: "all", homeProject: null, homeLayout: "list" });
  useShell.setState({ namingProject: false });
  useWorkspace.setState({ ...derive(initialLayout()), notes: [], recent: [], navigated: false });
});
afterEach(cleanup);

describe("Home", () => {
  it("greets a blank vault with the first steps and the Welcome page, and no sample content", async () => {
    const vault = await home(TEMPLATES);
    const start = await screen.findByRole("region", { name: "Start here" });
    expect(screen.queryByRole("region", { name: "Start from a template" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Projects" })?.closest("main")).toBeFalsy();
    await act(async () => fireEvent.click(within(start).getByRole("button", { name: "Open the Welcome page" })));
    await expect.poll(() => useWorkspace.getState().place.path, { timeout: 15_000 }).toBe("library/welcome-to-kasten.md");
    expect((await vault.read("library/welcome-to-kasten.md")).text).toContain("title: Welcome to KastenFlow");
  });

  it("leaves the blank-vault welcome out once there is writing", async () => {
    await home({ ...TEMPLATES, "library/idea.md": "---\ntitle: An idea\n---\nText.\n" });
    await screen.findByRole("region", { name: "Today" });
    expect(screen.queryByRole("region", { name: "Getting started" })).toBeNull();
  });

  it("is short by default: what you were on, today, what needs you and the projects, and nothing else", async () => {
    await home({
      ...TEMPLATES,
      "library/idea.md": "---\ntitle: An idea\n---\nText.\n",
      "inbox/note.md": "---\ntitle: A note\ntype: card\n---\nText.\n",
      "projects/p/_project.md": "---\ntitle: Trip\ntype: project\n---\n",
    });
    await act(async () => useWorkspace.getState().openPath("library/idea.md"));
    await act(async () => useWorkspace.getState().go({ view: "home" }));
    const pane = screen.getByRole("region", { name: "Pane" });
    for (const name of ["Go on with", "Today", "Needs you", "Projects"]) expect(await within(pane).findByRole("region", { name })).toBeTruthy();
    for (const name of ["Recent", "Next dates", "To-dos", "Journal", "Pages", "Whiteboards", "Decks", "Inbox", "This week"]) expect(within(pane).queryByRole("region", { name })).toBeNull();
    // What waits is said once, a line and a button.
    expect(within(await within(pane).findByRole("region", { name: "Needs you" })).getAllByRole("button").map((b) => b.textContent)).toEqual(["1 note waits in the InboxSort"]);
    // Its name is in the pane's row, with the date, one New button and Customize. No greeting, no row of buttons.
    expect(within(pane).getByRole("heading", { level: 1 }).textContent).toBe("Home");
    expect(within(pane).queryByText(/Good (morning|afternoon|evening)/)).toBeNull();
    expect(within(pane).getByRole("textbox", { name: "Quick note" })).toBeTruthy();
    expect(within(pane).getByRole("button", { name: "New" })).toBeTruthy();
    for (const old of ["Quick note", "Today's journal", "From a template", "New deck", "Search"]) expect(within(pane).queryByRole("button", { name: old })).toBeNull();
  });

  it("goes with the arrows from the line at the top through every part and back, and opens beside with Space", async () => {
    await home({
      ...TEMPLATES,
      "library/idea.md": "---\ntitle: An idea\n---\nText.\n",
      "inbox/note.md": "---\ntitle: A note\ntype: card\n---\nText.\n",
      "projects/p/_project.md": "---\ntitle: Trip\ntype: project\n---\n",
    });
    await act(async () => useWorkspace.getState().openPath("library/idea.md"));
    await act(async () => useWorkspace.getState().go({ view: "home" }));
    const pane = screen.getByRole("region", { name: "Pane" });
    for (const name of ["Go on with", "Needs you", "Projects"]) await within(pane).findByRole("region", { name });
    const line = within(pane).getByRole("textbox", { name: "Quick note" });
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    line.focus();
    const seen: string[] = [];
    for (let i = 0; i < 12; i++) {
      press("ArrowDown");
      const part = document.activeElement!.closest("section")?.getAttribute("aria-label") ?? "";
      if (seen.at(-1) !== part) seen.push(part);
    }
    expect(seen.filter((part) => ["Go on with", "Needs you", "Projects"].includes(part))).toEqual(["Go on with", "Needs you", "Projects"]);
    for (let i = 0; i < 14; i++) press("ArrowUp");
    expect(document.activeElement).toBe(line);
    // Each part is one stop for Tab.
    for (const part of pane.querySelectorAll("[data-section]")) expect([...part.querySelectorAll<HTMLElement>("button")].filter((b) => b.tabIndex === 0).length).toBeLessThanOrEqual(1);
    act(() => within(pane).getByRole("button", { name: /^An idea/ }).focus());
    press(" ");
    await expect.poll(() => usePeek.getState().peek?.path).toBe("library/idea.md");
    act(() => usePeek.setState({ peek: null }));
  });

  it("goes to the line with C, also where the focus is on the part of the window around Home", async () => {
    await home(TEMPLATES);
    const pane = screen.getByRole("region", { name: "Pane" });
    const line = await within(pane).findByRole("textbox", { name: "Quick note" });
    // Where G and then H leave it.
    const around = line.closest<HTMLElement>("[data-scroll-root]")!;
    around.tabIndex = -1;
    around.focus();
    expect(document.activeElement).toBe(around);
    fireEvent.keyDown(around, { key: "c" });
    expect(document.activeElement).toBe(line);
  });

  it("puts a card away with “Not now”, and Undo brings it back", async () => {
    await home({ ...TEMPLATES, "library/idea.md": "---\ntitle: An idea\n---\nText.\n", "library/other.md": "---\ntitle: Another\n---\nText.\n" });
    act(() => workedOn("library/other.md", "wrote"));
    act(() => workedOn("library/idea.md", "wrote"));
    const part = await screen.findByRole("region", { name: "Go on with" });
    fireEvent.click(await within(part).findByRole("button", { name: "More for An idea" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Not now/ }));
    await expect.poll(() => within(part).queryByRole("button", { name: /^An idea/ })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(await within(part).findByRole("button", { name: /^An idea/ })).toBeTruthy();
  });

  it("keeps the sections chosen with Customize, in their order, and puts the usual layout back", async () => {
    await home({ ...TEMPLATES, "library/idea.md": "---\ntitle: An idea\n---\nText.\n" });
    expect(screen.queryByRole("region", { name: "This week" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Customize home" }));
    const menu = await screen.findByRole("dialog", { name: "Customize home" });
    const reset = within(menu).getByRole("button", { name: "Reset to the usual layout" }) as HTMLButtonElement;
    expect(reset.disabled).toBe(true);
    fireEvent.click(within(menu).getByRole("checkbox", { name: /This week/ }));
    // The card's code loads when it is first asked for (the whiteboard and deck thumbnails come with it).
    expect(await screen.findByRole("region", { name: "This week" }, { timeout: 20_000 })).toBeTruthy();
    expect(usePrefs.getState().homeSections).toEqual(["needs", "schedule", "goon", "projects", "week", "earlier"]);
    fireEvent.click(within(menu).getByRole("checkbox", { name: /Projects/ }));
    expect(usePrefs.getState().homeSections).toEqual(["needs", "schedule", "goon", "week", "earlier"]);
    fireEvent.click(within(menu).getByRole("button", { name: "Put This week in the narrow column" }));
    expect(usePrefs.getState().homeSections).toEqual(["needs", "schedule", "goon", "week", "earlier", "side:week"]);
    expect(JSON.parse(localStorage.getItem("kasten.prefs")!).homeSections).toContain("week");
    expect(reset.disabled).toBe(false);
    fireEvent.click(reset);
    expect(usePrefs.getState().homeSections).toBeNull();
    await expect.poll(() => screen.queryByRole("region", { name: "This week" })).toBeNull();
  });

  it("lists every project's pages, and the rest, each a click away, when Pages is turned on", async () => {
    usePrefs.setState({ homeSections: ["recent", "pages"] });
    const vault = await home({
      ...TEMPLATES,
      "projects/trip/_project.md": "---\nid: T\ntitle: Trip\ntype: project\n---\n",
      "projects/trip/pages/packing.md": "---\nid: P\ntitle: Packing\n---\n",
      "projects/trip/pages/snacks.md": "---\ntitle: Snacks\nparent: P\n---\n",
      "projects/trip/pages/budget.md": "---\ntitle: Budget\n---\n",
      "projects/trip/cards/idea.md": "---\ntitle: A card\ntype: card\n---\n",
      "projects/garden/_project.md": "---\ntitle: Garden\ntype: project\n---\n",
      "library/idea.md": "---\ntitle: An idea\n---\nText.\n",
    });
    const pane = screen.getByRole("region", { name: "Pane" });
    // The section's code is fetched when it is turned on.
    const trip = await within(pane).findByRole("group", { name: "Trip" }, { timeout: 10_000 });
    const pages = within(pane).getByRole("region", { name: "Pages" });
    // The project's pages, sub-pages under their page; cards stay in the library.
    const names = within(trip)
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label") ?? b.querySelector(".kasten-dash-row-title")?.textContent ?? b.textContent);
    expect(names).toEqual(["Trip", "New page in Trip", "Budget", "Packing", "Snacks"]);
    expect(within(trip).queryByText("A card")).toBeNull();
    expect(within(pages).getByRole("group", { name: "Other pages" }).textContent).toContain("An idea");
    await act(async () => fireEvent.click(within(trip).getByRole("button", { name: /^Snacks/ })));
    await expect.poll(() => useWorkspace.getState().place.path).toBe("projects/trip/pages/snacks.md");
    // A project with no pages yet offers its first.
    await act(async () => useWorkspace.getState().go({ view: "home" }));
    const garden = within(await within(screen.getByRole("region", { name: "Pane" })).findByRole("region", { name: "Pages" })).getByRole("group", { name: "Garden" });
    await act(async () => fireEvent.click(within(garden).getByRole("button", { name: "New page in Garden" })));
    // It opens as a draft, and its first input makes it in the project.
    const draft = useWorkspace.getState().place.path!;
    expect((await vault.list()).some((n) => n.path.startsWith("projects/garden/"))).toBe(true);
    expect((await vault.list()).some((n) => n.path.startsWith("projects/garden/pages/"))).toBe(false);
    await act(async () => void (await useWorkspace.getState().client!.rename(draft, "Beds")));
    await expect.poll(async () => (await vault.list()).some((n) => n.path.startsWith("projects/garden/pages/"))).toBe(true);
  });

  it("adds a to-do from Home to today's journal and lists it as written", async () => {
    usePrefs.setState({ homeSections: ["todo"] });
    const vault = await home({ ...TEMPLATES, "templates/journal.md": '---\ntitle: "{{date}}"\ntype: journal\n---\n' });
    const todos = await screen.findByRole("region", { name: "To-dos" });
    const field = within(todos).getByRole("textbox", { name: "Add a to-do" });
    fireEvent.change(field, { target: { value: "Pack snacks - fruit + nuts" } });
    await act(async () => fireEvent.submit(field.closest("form")!));
    await expect.poll(async () => (await vault.read(journalPath(dayFrom(0))).catch(() => null))?.text ?? "").toContain("## To-dos\n\n- [ ] Pack snacks - fruit + nuts\n");
    expect(await within(todos).findByRole("checkbox", { name: "Pack snacks - fruit + nuts" })).toBeTruthy();
  });

  it("starts a new project in the sidebar's name field from “New”, beside the projects", async () => {
    usePrefs.setState({ homeSections: ["projects", "recent"] });
    await home({ ...TEMPLATES, "projects/p/_project.md": "---\ntitle: Existing\ntype: project\n---\n" });
    const pane = screen.getByRole("region", { name: "Pane" });
    const projects = await within(pane).findByRole("region", { name: "Projects" });
    expect(within(projects).getByRole("button", { name: /Existing/ })).toBeTruthy();
    fireEvent.click(within(pane).getByRole("button", { name: "New" }));
    await act(async () => fireEvent.click(await screen.findByRole("menuitem", { name: /New project|Project/ })));
    expect(await screen.findByRole("textbox", { name: "Project name" })).toBeTruthy();
  });

  it("shows the favourites as a thin row, and nothing while there are none", async () => {
    usePrefs.setState({ favourites: [], homeSections: ["favourites", "recent"] });
    await home({ ...TEMPLATES, "library/idea.md": "---\ntitle: An idea\n---\nText.\n" });
    const pane = screen.getByRole("region", { name: "Pane" });
    await within(pane).findByRole("region", { name: "Recent" });
    expect(within(pane).queryByRole("group", { name: "Favourites" })).toBeNull();
    act(() => usePrefs.setState({ favourites: ["library/idea.md"] }));
    const row = await within(pane).findByRole("group", { name: "Favourites" });
    await act(async () => fireEvent.click(within(row).getByRole("button", { name: /An idea/ })));
    expect(useWorkspace.getState().place.path).toBe("library/idea.md");
    act(() => usePrefs.setState({ favourites: [] }));
  });
});
