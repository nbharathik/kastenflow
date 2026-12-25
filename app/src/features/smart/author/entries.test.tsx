// Where smart pages are started and changed from: the "+ New" menu, the
// capture field's /smart, the tab "+" menu, the palette and the page menu.
// Each entry exists, says plain words, and is reachable from the keyboard.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePlugins } from "../../../plugins/registry";
import { matchingActions, newActions, slashActions } from "../../home/actions";
import { forgetProjectSmart, useProjectSmart } from "../availability";
import { NewMenu } from "../../home/NewMenu";
import { KEY_SECTIONS } from "../../shortcuts/catalog";
import { allCommands } from "../../workspace/overlays/commands";
import { registerPage } from "../../workspace/page/open-page";
import { usePageLayouts } from "../../workspace/page/page-layout";
import type { PageSession } from "../../workspace/page/page-session";
import { useWorkspace } from "../../workspace/store";
import type { NoteMeta } from "../../../lib/vault/types";
import type { MenuEntry } from "../../../shell/menu-types";
import { newTabItems } from "../../../shell/NewTab";
import { PALETTE_IDS, pageMenuEntries } from "../../../shell/page-menu";
import { STARTERS } from "./starter-list";

const flows = vi.hoisted(() => ({ newSmartPage: vi.fn(async () => null), saveSmartTemplate: vi.fn(async () => true), exportSmartHtml: vi.fn(async () => null) }));
vi.mock("./flows", () => flows);
const picker = vi.hoisted(() => ({ chooseStarter: vi.fn(() => () => {}) }));
vi.mock("./starter-picker", () => picker);

// Smart pages are a plugin that is off until a person turns it on: these entries are the ones shown with it on.
beforeEach(() => {
  forgetProjectSmart();
  usePlugins.setState({ on: { smart: true } });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  usePlugins.setState({ on: {} });
});

const note = (extra: Partial<NoteMeta> = {}) => ({ path: "library/a.md", id: "a", title: "A", kind: "page", locked: false, tags: [], props: {}, ...extra }) as NoteMeta;
const labels = (list: MenuEntry[]): string[] => list.flatMap((e) => (e === "divider" || "heading" in e || "custom" in e ? [] : "submenu" in e ? [e.label, ...labels(e.submenu)] : "foot" in e ? labels(e.foot) : [e.label]));

describe("the starters", () => {
  it("are the ones the app ships, by the names the app has", () => {
    expect(STARTERS.map((s) => s.id)).toEqual(["dashboard", "tracker", "gallery", "map", "timeline", "habits", "countdown", "reading", "board", "calendar", "progress", "focus", "week"]);
    const rust = readFileSync("src-tauri/src/smart/starters.rs", "utf8");
    const named = [...rust.matchAll(/starter!\(\s*"(\w+)",\s*"([^"]+)"/g)].map((m) => [m[1], m[2]]);
    expect(named).toEqual(STARTERS.map((s) => [s.id, s.name]));
  });
});

describe("+ New", () => {
  it("opens the gallery from New smart page, with the keyboard or the mouse", async () => {
    render(<NewMenu />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "New" }), { detail: 0 }));
    await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: "New smart page" })));
    await vi.waitFor(() => expect(picker.chooseStarter).toHaveBeenCalledWith());
  });

  it("makes a page from a starter typed in the capture field", async () => {
    slashActions().find((a) => a.label === "Smart page: Tracker")!.run();
    await vi.waitFor(() => expect(flows.newSmartPage).toHaveBeenCalledWith("tracker"));
  });

  it("is found by typing /smart in the capture field, each starter a row of its own", () => {
    const found = matchingActions(slashActions(), "smart").map((a) => a.label);
    expect(found).toEqual(["New smart page", "Smart page: Dashboard", "Smart page: Tracker", "Smart page: Gallery", "Smart page: Map", "Smart page: Timeline", "Smart page: more…"]);
    expect(matchingActions(slashActions(), "map").map((a) => a.label)).toContain("Smart page: Map");
  });

  it("is in the tab + menu too", () => {
    expect(labels(newTabItems())).toContain("New smart page");
  });
});

describe("the palette", () => {
  const ids = ["smart-new", "smart-turn-into", "smart-back", "smart-edit-code", "smart-save-template", "smart-export-html", "smart-improve", "smart-fix-errors", "smart-present"];

  it("has a command for each, in the shortcut list too", () => {
    const palette = new Map(allCommands().map((c) => [c.id, c]));
    const catalog = new Set(KEY_SECTIONS.flatMap((s) => s.ids));
    for (const id of ids) {
      expect(palette.has(id), id).toBe(true);
      expect(catalog.has(id), id).toBe(true);
      expect(palette.get(id)!.label.length).toBeGreaterThan(8);
    }
  });

  it("offers the ones that change a page only where they apply", () => {
    const palette = new Map(allCommands().map((c) => [c.id, c]));
    // No page is open here: only starting a new one applies.
    expect(palette.get("smart-new")!.when?.() ?? true).toBe(true);
    for (const id of ["smart-turn-into", "smart-back", "smart-edit-code", "smart-save-template", "smart-export-html", "smart-improve", "smart-fix-errors", "smart-present"]) {
      expect(palette.get(id)!.when?.(), id).toBe(false);
    }
  });

  it("offers the notes side and the history of its code on a smart page alone", () => {
    const applies = () => ["smart-page-flip", "smart-page-history"].map((id) => allCommands().find((c) => c.id === id)!.when!());
    const page = note();
    const was = useWorkspace.getState();
    useWorkspace.setState({ notes: [page], place: { view: "page", path: page.path } });
    const session = { path: page.path, unsaved: false } as PageSession;
    const close = registerPage(session, () => {}, () => {});
    expect(applies()).toEqual([false, false]);
    usePageLayouts.setState({ of: new Map([[session, { layout: "smart" } as never]]) });
    expect(applies()).toEqual([true, true]);
    close();
    usePageLayouts.setState({ of: new Map() });
    useWorkspace.setState({ notes: was.notes, place: was.place });
  });
});

describe("the page menu", () => {
  const entries = (smartPage: boolean) => pageMenuEntries({ note: note(), smart: false, smartPage, hasMap: false, sourceOpen: false, chooseOpens: () => {} });

  it("offers Turn into smart page on an ordinary page, and no smart rows", () => {
    const rows = labels(entries(false));
    expect(rows).toContain("Turn into smart page…");
    for (const row of ["Edit code", "Back to a normal page", "Save as smart template", "Export as HTML file"]) expect(rows).not.toContain(row);
  });

  it("offers Edit code, Back to a normal page, Save as smart template and Export on a smart page", () => {
    const rows = labels(entries(true));
    for (const row of ["Edit code", "Back to a normal page", "Save as smart template", "Export as HTML file", "Print or save as PDF", "Present this page"]) expect(rows, row).toContain(row);
    expect(rows).not.toContain("Turn into smart page…");
  });

  it("gives each a palette command that exists", () => {
    const ids = new Set(allCommands().map((c) => c.id));
    const doing = (list: MenuEntry[]): string[] => list.flatMap((e) => (e === "divider" || "heading" in e || "custom" in e ? [] : "submenu" in e ? doing(e.submenu) : "foot" in e ? doing(e.foot) : [e.label]));
    for (const row of [...doing(entries(true)), ...doing(entries(false))]) {
      if (row === "Open links from this page in…") continue;
      expect(PALETTE_IDS[row], row).toBeTruthy();
      expect(ids.has(PALETTE_IDS[row]!), row).toBe(true);
    }
  });

  it("runs Save as smart template and Export from the menu rows", async () => {
    const rows = entries(true);
    const find = (list: MenuEntry[], label: string): MenuEntry | undefined => {
      for (const e of list) {
        if (e === "divider" || "heading" in e || "custom" in e || "foot" in e) continue;
        if ("submenu" in e) {
          const hit = find(e.submenu, label);
          if (hit) return hit;
        } else if (e.label === label) return e;
      }
      return undefined;
    };
    await act(async () => (find(rows, "Save as smart template") as { onSelect(): void }).onSelect());
    await vi.waitFor(() => expect(flows.saveSmartTemplate).toHaveBeenCalledWith("library/a.md", "A"));
    await act(async () => (find(rows, "Export as HTML file") as { onSelect(): void }).onSelect());
    await vi.waitFor(() => expect(flows.exportSmartHtml).toHaveBeenCalledWith("library/a.md", "A"));
  });

  it("keeps the menu in a submenu where the rows are named plainly (no ops, commits or ids)", () => {
    for (const row of labels(entries(true))) expect(row).not.toMatch(/\b(op|commit|sidecar|session|id)\b/i);
  });
});

describe("while smart pages are off (the plugin's default)", () => {
  beforeEach(() => usePlugins.setState({ on: { smart: false } }));
  const entries = (smartPage: boolean, project?: string) => pageMenuEntries({ note: note(project ? { project } : {}), smart: false, smartPage, hasMap: false, sourceOpen: false, chooseOpens: () => {} });
  const SMART_ROWS = ["Smart layout", "Turn into smart page…", "Edit code", "Save as smart template", "Export as HTML file"];

  it("leaves New smart page out of the + New menu, the capture field's /smart and the tab + menu", () => {
    expect(newActions().find((a) => a.id === "smart")).toBeUndefined();
    expect(matchingActions(slashActions(), "smart")).toEqual([]);
    expect(labels(newTabItems())).not.toContain("New smart page");
  });

  it("leaves out the palette commands that start or change a smart page, and keeps the way back", () => {
    const palette = new Map(allCommands().map((c) => [c.id, c]));
    expect(palette.get("smart-new")!.when?.()).toBe(false);
    for (const id of ["smart-turn-into", "smart-edit-code", "smart-save-template", "smart-export-html", "smart-improve", "smart-fix-errors", "smart-present", "smart-page-layout", "smart-page-flip", "smart-page-history"]) {
      expect(palette.get(id)!.when?.(), id).toBe(false);
    }
  });

  it("leaves Turn into smart page and the smart rows out of an ordinary page's menu", () => {
    const rows = labels(entries(false));
    for (const row of SMART_ROWS) expect(rows, row).not.toContain(row);
  });

  it("lets a page that is already smart go back to a normal page, and offers nothing else of it", () => {
    const rows = labels(entries(true));
    expect(rows).toContain("Back to a normal page");
    expect(rows).toContain("Smart layout");
    for (const row of ["Turn into smart page…", "Edit code", "Save as smart template", "Export as HTML file"]) expect(rows, row).not.toContain(row);
  });

  it("follows the project: on in one project shows the entries there, off in another hides them where the vault is on", () => {
    useProjectSmart.setState({ projects: { trip: "on" }, known: true });
    expect(labels(entries(false, "trip"))).toContain("Turn into smart page…");
    expect(labels(entries(false, "other"))).not.toContain("Turn into smart page…");
    expect(newActions().find((a) => a.id === "smart"), "a new page in the library follows the vault").toBeUndefined();

    usePlugins.setState({ on: { smart: true } });
    useProjectSmart.setState({ projects: { trip: "off" }, known: true });
    expect(labels(entries(false, "trip"))).not.toContain("Turn into smart page…");
    expect(labels(entries(false, "other"))).toContain("Turn into smart page…");
    expect(newActions().find((a) => a.id === "smart")).toBeDefined();
  });
});
