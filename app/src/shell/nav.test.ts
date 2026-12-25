import { describe, expect, it } from "vitest";

import { availableNav, bestNav, defaultPinned, findNav, groupedNav, moveNav, NAV, NAV_GROUPS, pin, pinnedIds, placeNav, placeOfNav, showsNav, sidebarNav, unpin, type NavItem } from "./nav";

const ids = (items: readonly NavItem[]) => items.map((i) => i.id as string);

describe("the registry of views", () => {
  it("lists each view once, in a group the list knows", () => {
    expect(new Set(ids(NAV)).size).toBe(NAV.length);
    const groups = new Set(NAV_GROUPS.map((g) => g.id));
    for (const item of NAV) expect(groups.has(item.group), item.id).toBe(true);
  });

  it("groups the views as the list shows them", () => {
    const all = groupedNav(NAV).map((g) => [g.label, ids(g.items)]);
    expect(all).toEqual([
      ["Capture", ["inbox", "journal"]],
      ["Think", ["boards", "slides", "graph"]],
      ["Organise", ["projects", "library", "tags", "collections", "tasks", "calendar", "reviews", "highlights", "references"]],
      ["Tools", ["skills", "chat", "automations", "agents", "browser", "published", "import", "history", "trash", "search", "review"]],
    ]);
  });

  it("lists the Projects hub under Organise, opened by its view and not pinned", () => {
    expect(findNav("projects")).toMatchObject({ label: "Projects", icon: "project", group: "organise" });
    expect(defaultPinned()).not.toContain("projects");
    expect(placeOfNav("projects")).toEqual({ view: "projects" });
    expect(showsNav({ view: "projects" }, "projects")).toBe(true);
    expect(showsNav({ view: "overview", path: "projects/a/_project.md" }, "projects")).toBe(false);
    expect(ids(availableNav())).toContain("projects");
  });

  it("lists the daily and weekly reviews under Organise, not pinned, opened by their view", () => {
    expect(findNav("reviews")).toMatchObject({ label: "Reviews", group: "organise" });
    expect(defaultPinned()).not.toContain("reviews");
    expect(placeOfNav("reviews")).toEqual({ view: "reviews" });
    // Either kind of review shows the row.
    expect(showsNav({ view: "reviews", path: "weekly" }, "reviews")).toBe(true);
    expect(showsNav({ view: "review" }, "reviews")).toBe(false);
  });

  it("pins the daily drivers until the person chooses", () => {
    expect(defaultPinned()).toEqual(["inbox", "journal", "tasks", "calendar", "slides"]);
  });

  it("has no Captures row: its database is the Tag Database's, so that row shows it open", () => {
    expect(ids(NAV)).not.toContain("captures");
    expect(findNav("captures" as never)).toBeUndefined();
    expect(placeOfNav("tags")).toEqual({ view: "tags" });
    expect(showsNav({ view: "tags", path: "#capture" }, "tags")).toBe(true);
    expect(showsNav({ view: "tags", path: "#paper" }, "tags")).toBe(true);
  });

  it("holds the views that are not built yet back until they say they are there", () => {
    const here = ids(availableNav());
    expect(here).not.toContain("browser");
    // It is named, so a later phase needs only to say `available: () => true`.
    expect(ids(NAV)).toContain("browser");
    // The graph has arrived; diagrams is a plugin's row (see plugins/diagrams), listed under Think, not pinned.
    expect(here).toContain("graph");
    expect(findNav("graph")?.label).toBe("Graph");
    expect(defaultPinned()).not.toContain("plugin:diagrams");
    // Review shows only while proposals wait, and none do here.
    expect(here).not.toContain("review");
    expect(here).toContain("trash");
  });

  it("names every view for a tab, there or not", () => {
    expect(findNav("trash")?.label).toBe("Trash");
    expect(findNav("review")?.label).toBe("Review");
    expect(findNav("home")).toBeUndefined();
  });
});

describe("pinned views", () => {
  it("falls back to the usual set, and reads what was saved without views that are gone or repeated", () => {
    expect(pinnedIds(null)).toEqual(defaultPinned());
    expect(pinnedIds(["trash", "gone", "inbox", "trash"])).toEqual(["trash", "inbox"]);
    expect(pinnedIds([])).toEqual([]);
  });

  it("pins at the end, unpins, and moves a place at a time", () => {
    expect(pin(["inbox"], "slides")).toEqual(["inbox", "slides"]);
    expect(pin(["inbox", "slides"], "inbox")).toEqual(["inbox", "slides"]);
    expect(unpin(["inbox", "slides"], "inbox")).toEqual(["slides"]);
    expect(unpin(["inbox"], "slides")).toEqual(["inbox"]);
    expect(moveNav(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveNav(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
    // At an end, or not pinned: unchanged.
    expect(moveNav(["a", "b"], "a", -1)).toEqual(["a", "b"]);
    expect(moveNav(["a", "b"], "b", 1)).toEqual(["a", "b"]);
    expect(moveNav(["a", "b"], "z", 1)).toEqual(["a", "b"]);
  });

  it("puts a dragged view before the one it is let go over, pinned before or not", () => {
    expect(placeNav(["a", "b", "c"], "x", 1)).toEqual(["a", "x", "b", "c"]);
    expect(placeNav(["a", "b", "c"], "a", 2)).toEqual(["b", "a", "c"]);
    expect(placeNav(["a", "b", "c"], "c", 0)).toEqual(["c", "a", "b"]);
    expect(placeNav(["a", "b", "c"], "b", 3)).toEqual(["a", "c", "b"]);
    expect(placeNav(["a", "b"], "b", 1)).toEqual(["a", "b"]);
  });
});

describe("what the sidebar shows", () => {
  const pinned = ["inbox", "journal", "tasks", "calendar"];

  it("shows the pinned views, in the order pinned", () => {
    expect(ids(sidebarNav(["tasks", "inbox"], {}))).toEqual(["tasks", "inbox"]);
    expect(ids(sidebarNav(pinned, {}))).toEqual(pinned);
  });

  it("keeps an unpinned view in sight while it is open", () => {
    expect(ids(sidebarNav(pinned, { open: "slides" }))).toEqual([...pinned, "slides"]);
    // A pinned one open is not shown twice.
    expect(ids(sidebarNav(pinned, { open: "tasks" }))).toEqual(pinned);
    // A view with no row (Home, a page) adds nothing.
    expect(ids(sidebarNav(pinned, { open: "home" }))).toEqual(pinned);
  });

  it("keeps an unpinned view with a count in sight", () => {
    expect(ids(sidebarNav(["journal"], { counted: new Set(["inbox"]) }))).toEqual(["journal", "inbox"]);
    expect(ids(sidebarNav(["journal"], { open: "trash", counted: new Set(["inbox", "history"]) }))).toEqual(["journal", "inbox", "history", "trash"]);
  });

  it("never shows a view that is not there", () => {
    expect(ids(sidebarNav(["browser", "inbox"], { open: "browser", counted: new Set(["browser"]) }))).toEqual(["inbox"]);
  });

  it("shows Review when proposals wait, where it keeps its rule", () => {
    const waiting: NavItem[] = NAV.map((item) => (item.id === "review" ? { ...item, available: () => true } : item)).filter((i) => i.available?.() ?? true);
    // Counted, not pinned: it shows.
    expect(ids(sidebarNav(pinned, { counted: new Set(["review"]) }, waiting))).toEqual([...pinned, "review"]);
    // Without a count it does not.
    expect(ids(sidebarNav(pinned, {}, waiting))).toEqual(pinned);
  });

  it("narrows the list by label, any case, dropping groups left empty", () => {
    const items = availableNav();
    expect(groupedNav(items, "TA").map((g) => [g.label, ids(g.items)])).toEqual([["Organise", ["tags", "tasks"]]]);
    expect(groupedNav(items, "  ")).toEqual(groupedNav(items));
    expect(groupedNav(items, "zzz")).toEqual([]);
    // A view that was called otherwise is found by that name still.
    expect(bestNav(items, "card library")?.id).toBe("library");
    expect(groupedNav(items, "tag database").map((g) => ids(g.items))).toEqual([["tags"]]);
  });

  it("opens the view that begins with what was typed, before one that only has it", () => {
    const diagrams: NavItem = { id: "plugin:diagrams", label: "Diagrams", icon: "diagram", group: "think" };
    const best = (query: string) => bestNav([diagrams, ...NAV], query)?.id;
    expect(best("gra")).toBe("graph");
    expect(best("data")).toBe("tags");
    expect(best("AGR")).toBe("plugin:diagrams");
    expect(best("zzz")).toBeUndefined();
  });
});
