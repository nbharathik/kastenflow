import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { COMMANDS } from "../features/workspace/overlays/commands";
import { useTags } from "../features/tags/store";
import { usePrefs } from "../features/workspace/prefs";
import { useWorkspace } from "../features/workspace/store";
import type { NoteMeta, TagSchema } from "../lib/vault/types";
import { Menu } from "./Menu";
import type { MenuEntry } from "./menu-types";
import { PALETTE_IDS, pageMenuEntries } from "./page-menu";

const note = (extra: Partial<NoteMeta>) => ({ path: "library/a.md", id: "a", title: "A", kind: "page", locked: false, tags: [], props: {}, ...extra }) as NoteMeta;
const entries = (n: NoteMeta, smart = false) => pageMenuEntries({ note: n, smart, hasMap: false, sourceOpen: false });

/** The menu as plain text: "-" a divider, "# x" a heading, "> x" a submenu, "  y" its rows, "= x" a row that stays at the foot. */
function outline(list: MenuEntry[], depth = ""): string[] {
  return list.flatMap((e) => {
    if (e === "divider") return ["-"];
    if ("heading" in e) return [`${depth}# ${e.heading}`];
    if ("custom" in e) return [`${depth}[${e.id}]`];
    if ("submenu" in e) return [`${depth}> ${e.label}`, ...outline(e.submenu, `${depth}  `)];
    if ("foot" in e) return e.foot.map((row) => `= ${row.label}`);
    return [`${depth}${e.label}`];
  });
}

/** The labels of rows that do something (submenu parents and headings left out). A submenu with a command of its own counts as one row. */
const labels = (list: MenuEntry[]): string[] =>
  list.flatMap((e) => (e === "divider" || "heading" in e || "custom" in e ? [] : "submenu" in e ? (PALETTE_IDS[e.label] ? [e.label] : labels(e.submenu)) : "foot" in e ? labels(e.foot) : [e.label]));

// Folded by how many there are, so that both ways are met here.
beforeEach(() => usePrefs.setState({ propsFold: "auto" }));
afterEach(cleanup);

describe("the page menu's structure", () => {
  // Smart pages are off until a person turns the plugin on, so the default menu has no smart rows.
  it("a note: its link, where to open it, its style, what is done to it, View, Present & export, Ask AI, and the trash at the foot; no Project, no smart rows", () => {
    expect(outline(entries(note({ path: "library/a.md" })))).toEqual([
      "Copy link",
      "> Open in",
      "  New tab",
      "  Split view",
      "  Side peek",
      "  Own window",
      "> Always open in",
      "Publish to the web…",
      "-",
      "[style]",
      "> Add",
      "  Icon",
      "  Cover",
      "  Property",
      "  Tag",
      "-",
      "  Sub-page",
      "Duplicate",
      "Move to…",
      "Merge into…",
      "Save as template",
      "Use as Home",
      "Lock for agents",
      "Hide from AI",
      "-",
      "> View",
      "  Show Markdown file",
      "  Write this page as a talk",
      "  Sections layout",
      "  Focus mode",
      "  Fold all sections",
      "  Unfold all sections",
      "  Mind map from this page",
      "  Tint what agents wrote",
      "> Present & export",
      "  Present this page",
      "  Turn sections into a deck",
      "  Copy as Markdown",
      "  Export…",
      "  Print or save as PDF",
      "-",
      "Ask AI about this page",
      "AI panel beside this page",
      "Use as an AI skill",
      "= Move to Trash",
    ]);
  });

  it("a project page adds the Project submenu", () => {
    const list = outline(entries(note({ kind: "project", path: "projects/trip/trip.md" })));
    expect(list).toContain("> Project");
    expect(list).toContain("  Hide project home");
    // Its own page always opens in full, so the words are about the pages in it.
    expect(list).toContain("> Pages inside open in");
    expect(list).not.toContain("> Always open in");
  });

  it("Add has only what the page does not have yet, and a day of the journal has none", () => {
    const adds = (n: NoteMeta) => outline(entries(n)).filter((row, i, all) => row === "> Add" || all.slice(0, i).lastIndexOf("> Add") >= 0).slice(1).filter((row, i, all) => row.startsWith("  ") && all.slice(0, i).every((r) => r.startsWith("  ")));
    expect(adds(note({ icon: "🌱", cover: "gradient-1" }))).toEqual(["  Property", "  Tag"]);
    expect(outline(entries(note({ kind: "journal", path: "journal/2026-10-22.md" })))).not.toContain("> Add");
  });

  it("the page that is Home offers the way back and to have it designed; what is not a page of its own cannot be Home", () => {
    const own = note({ props: { home: true } });
    useWorkspace.setState({ notes: [own, note({ path: "library/b.md", id: "b" })] });
    const rows = outline(entries(own));
    expect(rows).toContain("Back to the usual Home");
    expect(rows.slice(rows.indexOf("Ask AI to design Home"))).toEqual(["Ask AI to design Home", "Ask AI about this page", "AI panel beside this page", "Use as an AI skill", "= Move to Trash"]);
    expect(rows).not.toContain("Use as Home");
    const other = outline(entries(note({ path: "library/b.md", id: "b" })));
    expect(other).toContain("Use as Home");
    expect(other).not.toContain("Ask AI to design Home");
    for (const kind of ["project", "journal", "card"] as const) expect(outline(entries(note({ path: "library/c.md", id: "c", kind }))).filter((row) => row.includes("Home"))).toEqual([]);
    useWorkspace.setState({ notes: [] });
  });

  it("a locked page offers Unlock", () => {
    expect(labels(entries(note({ locked: true })))).toContain("Unlock for agents");
  });

  it("a journal day or other page the vault does not let move has no Duplicate, Move or template", () => {
    // movable() is false for the journal's day pages.
    const list = labels(entries(note({ kind: "journal", path: "journal/2026-10-22.md" })));
    expect(list).toContain("Lock for agents");
    expect(list).toContain("Move to Trash");
    expect(list).not.toContain("Duplicate");
    expect(list).not.toContain("Save as template");
  });

  it("offers Fold or Unfold properties only on a page that has some", () => {
    usePrefs.setState({ propsFold: "auto", propsFolded: {} });
    expect(labels(entries(note({})))).not.toContain("Fold properties");
    // A tag alone is no property, but what it asks for is, also while it is empty.
    const paper = () => labels(entries(note({ tags: ["paper"] })));
    useTags.setState({ schemas: [] });
    expect(paper()).not.toContain("Fold properties");
    useTags.setState({ schemas: [{ name: "Paper", properties: [{ key: "status", type: "text" }] } as unknown as TagSchema] });
    expect(paper()).toContain("Fold properties");
    useTags.setState({ schemas: null });
    const many = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6 };
    const folded = labels(entries(note({ id: "many", props: many })));
    expect(folded).toContain("Unfold properties");
    expect(folded).not.toContain("Fold properties");
  });
});

describe("palette parity", () => {
  it("every row has a palette command", () => {
    const ids = new Set(COMMANDS.map((c) => c.id));
    const all = [...labels(entries(note({}))), ...labels(entries(note({ kind: "project" }))), ...labels(entries(note({ locked: true }))), ...labels(entries(note({ tags: ["a"] }))), ...labels(entries(note({ props: { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6 } })))];
    for (const label of all) {
      expect(PALETTE_IDS[label], label).toBeTruthy();
      expect(ids.has(PALETTE_IDS[label]!), `${label} -> ${PALETTE_IDS[label]}`).toBe(true);
    }
  });
});

describe("the page menu in use", () => {
  const open = async () => {
    render(<Menu label="Page options" items={entries(note({}))}>…</Menu>);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Page options" }), { detail: 0 }));
  };

  it("focuses the first row", async () => {
    await open();
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: /^Copy link/ }));
  });

  it("custom content between rows: its buttons are reached by the arrows, then the next row", async () => {
    const items: MenuEntry[] = [
      { label: "First", onSelect: () => {} },
      { id: "style", custom: <div data-menu-focus=""><button type="button">Serif</button></div> },
      { label: "Last", onSelect: () => {} },
    ];
    render(<Menu label="Opts" items={items}>…</Menu>);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Opts" }), { detail: 0 }));
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "First" }));
    await act(async () => fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Serif" }));
    await act(async () => fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" }));
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Last" }));
  });

  it("opens View with → and closes it with ←; its rows are hidden until then", async () => {
    await open();
    expect(screen.queryByRole("menuitem", { name: "Focus mode" })).toBeNull();
    const row = screen.getByRole("menuitem", { name: "View" });
    row.focus();
    await act(async () => fireEvent.keyDown(row, { key: "ArrowRight" }));
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Show Markdown file" }));
    await act(async () => fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" }));
    expect(screen.queryByRole("menuitem", { name: /^Focus mode/ })).toBeNull();
    expect(document.activeElement).toBe(row);
  });
});
