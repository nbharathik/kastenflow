// The Library's date filters, groups and themed drop-downs, in the view itself.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { usePrefs } from "../workspace/prefs";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { loadPagesBar } from "../pick/PagesBar";
import { LibraryView } from "./LibraryView";

const SEED = {
  "library/old.md": "---\ntitle: Old note\ncreated: 2026-08-15\nupdated: 2026-08-16\ntags: [alpha]\n---\nFrom August.\n",
  "library/sun.md": "---\ntitle: Sunday note\ncreated: 2026-09-20\nupdated: 2026-09-20\n---\nFrom Sunday.\n",
  "library/wed.md": "---\ntitle: Wednesday note\ncreated: 2026-09-23\nupdated: 2026-09-23\ntags: [beta]\n---\nFrom today.\n",
  "projects/demo/_project.md": "---\ntitle: Demo project\ntype: project\ncreated: 2026-09-01\nupdated: 2026-09-02\n---\nThe project.\n",
};

// Wednesday 23 September 2026. Only the clock is faked: the view needs its timers.
beforeAll(loadPagesBar);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 8, 23, 12, 0) });
  localStorage.clear();
  usePrefs.setState({ weekStart: 1 });
  await useWorkspace.getState().connect({ client: new MemoryVault(SEED) });
  await act(async () => {
    render(<LibraryView />);
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// Plain DOM queries, as the view's other tests do.
const titles = () => [...document.querySelectorAll("[data-row][aria-label]")].map((row) => row.getAttribute("aria-label"));
const choose = (control: string, option: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${control}:`) }));
  fireEvent.click(within(screen.getByRole("listbox", { name: control })).getByRole("option", { name: option }));
};
const stored = () => JSON.parse(localStorage.getItem("kasten.library")!);

describe("themed drop-downs", () => {
  it("replace the browser's selects", () => {
    expect(document.querySelectorAll("select")).toHaveLength(0);
    for (const name of ["Project", "Tag", "Updated", "Created", "Sort", "Group by"]) expect(screen.getByRole("button", { name: new RegExp(`^${name}:`) })).toBeTruthy();
  });

  it("filter by project and tag, and remember them", () => {
    choose("Project", "Pages (no project)");
    expect(titles().sort()).toEqual(["Old note", "Sunday note", "Wednesday note"]);
    // Each tag shows how many notes carry it, after its name.
    choose("Tag", /^#beta/);
    expect(titles()).toEqual(["Wednesday note"]);
    expect(stored().filters).toMatchObject({ place: ":pages", tag: "beta" });
  });
});

describe("date filters", () => {
  it("show who was made or changed last month", () => {
    choose("Created", "Last month");
    expect(titles()).toEqual(["Old note"]);
    expect(screen.getByRole("button", { name: "Created: Created last month" })).toBeTruthy();
    expect(stored().filters.created).toBe("last-month");
    choose("Created", "Any time");
    expect(titles()).toHaveLength(4);
    choose("Updated", "Last month");
    expect(titles()).toEqual(["Old note"]);
  });

  it("start this week on the day Settings says", () => {
    choose("Updated", "This week");
    expect(titles().sort()).toEqual(["Wednesday note"]);
    cleanup();
    usePrefs.setState({ weekStart: 0 });
    render(<LibraryView />);
    // The saved choice is still there; on a Sunday-first week the Sunday card is in it.
    expect(titles().sort()).toEqual(["Sunday note", "Wednesday note"]);
  });

  it("take a month, stepping back from this one", () => {
    fireEvent.click(screen.getByRole("button", { name: /^Created:/ }));
    fireEvent.click(within(screen.getByRole("group", { name: "Created: a month" })).getByRole("button", { name: "Month before" }));
    expect(titles()).toEqual(["Old note"]);
    expect(stored().filters.created).toBe("month:2026-08");
    expect(screen.getByRole("button", { name: /^Created: Created: / }).textContent).toMatch(/2026/);
  });

  it("take a custom range, waiting while it is backwards", () => {
    fireEvent.click(screen.getByRole("button", { name: /^Updated:/ }));
    const group = screen.getByRole("group", { name: "Updated: a range" });
    const type = (field: "from" | "to", text: string) => {
      const input = within(group).getByRole("combobox", { name: `Updated ${field}` });
      fireEvent.change(input, { target: { value: text } });
      fireEvent.keyDown(input, { key: "Enter" });
    };
    type("from", "21 sep 2026");
    expect(titles()).toEqual(["Wednesday note"]);
    expect(stored().filters.updated).toBe("range:2026-09-21..");
    type("to", "2026-09-22");
    expect(titles()).toEqual([]);
    // An end before the start changes nothing yet.
    type("to", "2026-09-01");
    expect(stored().filters.updated).toBe("range:2026-09-21..2026-09-22");
    type("to", "2026-09-23");
    expect(titles()).toEqual(["Wednesday note"]);
  });

  it("clear with the Clear button", () => {
    choose("Created", "Today");
    expect(titles()).toEqual(["Wednesday note"]);
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(titles()).toHaveLength(4);
    expect(stored().filters.created).toBe("any");
  });

  it("are read from the search box: on:, created: and updated:", async () => {
    const search = screen.getByRole("searchbox", { name: "Find a card" });
    fireEvent.change(search, { target: { value: "on:2026-09-20" } });
    await vi.waitFor(() => expect(titles()).toEqual(["Sunday note"]));
    fireEvent.change(search, { target: { value: "created:2026-09 updated:2026-09-21.." } });
    await vi.waitFor(() => expect(titles()).toEqual(["Wednesday note"]));
  });
});

describe("a card's menu", () => {
  it("shows for a card and a table row on a right-click, with the ways to open it and what the bar can do", async () => {
    const grid = () => screen.getByRole("grid", { name: "Cards" });
    const names = () => within(screen.getByRole("menu")).getAllByRole("menuitem").map((item) => item.textContent);
    expect(fireEvent.contextMenu(within(grid()).getByRole("row", { name: "Wednesday note" }), { clientX: 40, clientY: 50 })).toBe(false);
    expect(names()).toEqual(expect.arrayContaining([expect.stringMatching(/^Open in new tab/), expect.stringMatching(/^Add a tag/), expect.stringMatching(/^Move to trash/)]));
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    expect(fireEvent.contextMenu(within(grid()).getByText("Sunday note"), { clientX: 7, clientY: 9 })).toBe(false);
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: /^Add a tag/ }));
    // The bar stands for that one card.
    expect((await screen.findByRole("toolbar", { name: "Picked cards" })).textContent).toContain("“Sunday note”");
  });
});

describe("groups", () => {
  it("head the cards by month, newest first, with counts", () => {
    choose("Group by", "Month");
    const headings = [...document.querySelectorAll("[role=rowgroup] button[aria-expanded]")].map((b) => b.textContent);
    expect(headings).toHaveLength(2);
    expect(headings[0]).toMatch(/2026.*3$/);
    expect(headings[1]).toMatch(/2026.*1$/);
    expect(stored().group).toBe("month");
    // Each group's cards sit under their heading.
    expect(document.querySelectorAll("[role=rowgroup][aria-label]")).toHaveLength(2);
  });

  it("fold and unfold a group, keeping its heading and count", () => {
    choose("Group by", "Tag");
    const heading = screen.getByRole("button", { name: /#alpha/ });
    expect(heading.getAttribute("aria-expanded")).toBe("true");
    expect(titles()).toHaveLength(4);
    fireEvent.click(heading);
    expect(screen.getByRole("button", { name: /#alpha/ }).getAttribute("aria-expanded")).toBe("false");
    expect(titles()).not.toContain("Old note");
    expect(titles()).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: /#alpha/ }));
    expect(titles()).toContain("Old note");
  });

  it("group the table too, and select only what is on show", () => {
    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    choose("Group by", "Type");
    const table = screen.getByRole("grid", { name: "Cards" });
    expect(within(table).getByRole("button", { name: /^Projects/ })).toBeTruthy();
    fireEvent.click(within(table).getByRole("button", { name: /^Pages/ }));
    expect(within(table).queryByText("Old note")).toBeNull();
    fireEvent.click(within(table).getByRole("checkbox", { name: "Pick all shown" }));
    expect(screen.getByRole("toolbar", { name: "Picked cards" }).textContent).toContain("1 picked");
  });

  it("go back to one list with no groups", () => {
    choose("Group by", "Month");
    choose("Group by", "No groups");
    expect(screen.getByRole("grid", { name: "Cards" })).toBeTruthy();
    expect(document.querySelectorAll("[role=rowgroup] button[aria-expanded]")).toHaveLength(0);
  });
});
