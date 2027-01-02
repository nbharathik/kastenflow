// A database inside a page: made from a name in the page, and
// shown there with the bar a Tag Database has.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { databaseLinks } from "../workspace/page/database-links";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { EmbeddedDatabase } from "./EmbeddedDatabase";
import { useTags } from "./store";
import { isBeside } from "./views/beside";

const PAPER = "name: paper\nproperties:\n  - {key: status, type: select, options: [Idea, Done]}\nviews:\n  - {name: All, type: table}\n";
const SEED = {
  "library/reading.md": "---\nid: 01K5Y2WE1C0MEPAGE000000009\ntitle: Reading\n---\n![[tags/paper.yaml]]\n",
  "tags/paper.yaml": PAPER,
  "library/a.md": "---\ntitle: Draft on sleep\ntags: [paper]\nprops:\n  status: Idea\n---\nA\n",
};

let vault: MemoryVault;
const schemaOf = async (name: string) => (await vault.tagSchemas()).find((s) => s.name === name)!;
const toasts = () => useWorkspace.getState().toasts.filter((t) => !t.text.startsWith("Added")).map((t) => t.text).join("\n");

beforeEach(async () => {
  localStorage.clear();
  useTags.setState({ schemas: null });
  vault = new MemoryVault(SEED);
  useWorkspace.setState({ toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  await useTags.getState().load();
});
afterEach(cleanup);

describe("Databases inside pages", () => {
  it("makes a database from a name, ready for every kind of view", async () => {
    const links = databaseLinks();
    expect(await links.createDatabase("Reading list", "gallery")).toEqual({ path: "tags/reading-list.yaml", view: "Gallery" });
    const made = await schemaOf("reading-list");
    // A status for a board and a date for a calendar, from the start.
    expect(made.properties.map((p) => [p.key, p.type])).toEqual([
      ["status", "select"],
      ["date", "date"],
    ]);
    expect(made.views).toEqual([{ name: "Gallery", type: "gallery", columns: [] }]);
    expect(await links.createDatabase("!!!", "table")).toBeNull();

    // A view of a kind is the tag's own when it has one, else added.
    expect(await links.viewOf("paper", "table")).toBe("All");
    expect(await links.viewOf("paper", "kanban")).toBe("Board");
    expect((await schemaOf("paper")).views).toEqual([
      { name: "All", type: "table" },
      { name: "Board", type: "kanban", group_by: "status", columns: [] },
    ]);
  });

  it("adds views, properties and notes from inside the page", async () => {
    render(<EmbeddedDatabase tag="paper" initial="" page={() => "library/reading.md"} />);
    expect(await screen.findByRole("tab", { name: /All/ })).toBeTruthy();
    expect(screen.getByText("Draft on sleep")).toBeTruthy();

    // "+": a gallery, shown at once.
    fireEvent.click(screen.getByRole("button", { name: "Add a view" }));
    await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: /Gallery/ })));
    expect(screen.getByRole("tab", { name: /Gallery/ }).getAttribute("aria-selected")).toBe("true");
    await expect.poll(async () => (await schemaOf("paper")).views.map((v) => v.name)).toEqual(["All", "Gallery"]);

    // Properties: what this view shows, and the way to the tag's own.
    fireEvent.click(screen.getByRole("button", { name: "Properties" }));
    const properties = screen.getByRole("dialog", { name: "Properties" });
    expect(within(properties).getByRole("switch", { name: "status" }).getAttribute("aria-checked")).toBe("false");
    fireEvent.click(within(properties).getByRole("button", { name: "Edit properties…" }));
    const editor = await screen.findByRole("dialog", { name: "Properties of #paper" });
    fireEvent.click(within(editor).getByRole("button", { name: "Cancel" }));

    // New: a page carrying the tag, the page's sub-page, opened beside.
    const had = new Set((await vault.list()).map((n) => n.path));
    await act(async () => fireEvent.click(within(screen.getByRole("toolbar", { name: "View settings" })).getByRole("button", { name: "New page" })));
    const made = await vi.waitFor(async () => {
      const found = (await vault.list()).find((n) => !had.has(n.path));
      expect(found).toBeTruthy();
      return found!;
    });
    expect(made.tags).toEqual(["paper"]);
    expect(made.parent).toBe("01K5Y2WE1C0MEPAGE000000009");
    expect(isBeside(made.path)).toBe(true);
  });

  it("shows the first pages of many, and draws of all of them only the rows the page has in sight", async () => {
    const files: Record<string, string> = { ...SEED };
    for (let i = 0; i < 300; i++) files[`library/p${i}.md`] = `---\ntitle: Paper ${1000 + i}\ntags: [paper]\n---\n`;
    await useWorkspace.getState().connect({ client: new MemoryVault(files) });
    await useTags.getState().load();
    const rows = () => screen.getAllByRole("rowheader").map((cell) => cell.querySelector(".kasten-table-title")!.textContent!);
    const { container } = render(
      <div className="kasten-page-main" style={{ overflowY: "auto" }}>
        <EmbeddedDatabase tag="paper" initial="" page={() => "library/reading.md"} />
      </div>,
    );
    await screen.findByText("Paper 1000");
    expect(rows()).toHaveLength(15);
    fireEvent.click(screen.getByRole("button", { name: "15 of 301 shown. Choose how many" }));
    const page = container.querySelector<HTMLElement>(".kasten-page-main")!;
    Object.defineProperty(page, "clientHeight", { configurable: true, value: 720 });
    await act(async () => fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "All" })));
    // The page has gone 3,600 px down the table, as a browser would say it.
    const box = container.querySelector<HTMLElement>("[data-in-page]")!;
    vi.spyOn(box, "getBoundingClientRect").mockReturnValue({ top: -3600, left: 0, right: 700, bottom: 7000, width: 700, height: 10600, x: 0, y: -3600, toJSON: () => ({}) });
    act(() => void fireEvent.scroll(page));
    const now = rows();
    expect(now.length).toBeLessThan(70);
    // 3,600 px less the header are 99 rows of 36: "Draft on sleep" and the papers before this one.
    expect(now).toContain("Paper 1100");
    expect(now).toContain("Paper 1115");
    expect(now).not.toContain("Paper 1000");
  });

  it("files new notes under the page where it sits now, after the page is renamed", async () => {
    let page = "library/reading.md";
    render(<EmbeddedDatabase tag="paper" initial="" page={() => page} />);
    await screen.findByRole("tab", { name: /All/ });
    // The page is renamed: its file moves, and the notes list follows.
    const renamed = await vault.rename(page, "Reading list");
    page = renamed.note.meta.path;
    await act(() => useWorkspace.getState().refresh());
    const had = new Set((await vault.list()).map((n) => n.path));
    await act(async () => fireEvent.click(within(screen.getByRole("toolbar", { name: "View settings" })).getByRole("button", { name: "New page" })));
    await expect.poll(async () => (await vault.list()).find((n) => !had.has(n.path))?.parent).toBe("01K5Y2WE1C0MEPAGE000000009");
    expect(toasts()).toBe("");
  });
});
