import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { registerPage } from "../features/workspace/page/open-page";
import { usePageLayouts } from "../features/workspace/page/page-layout";
import type { PageSession } from "../features/workspace/page/page-session";
import { usePrefs } from "../features/workspace/prefs";
import { MemoryVault } from "../features/workspace/preview/memory-vault";
import { useWorkspace } from "../features/workspace/store";
import { Menu } from "./Menu";
import { pageMenuEntries } from "./page-menu";
import { askPageOpens, PageOpensMenu, useAskedPageOpens } from "./PageOpens";
import { rowMenu } from "./sidebar/row-menu";
import type { SideRow } from "./sidebar/rows";

const PATH = "projects/toolbim/pages/a.md";
const PROJECT = "projects/toolbim/_project.md";
const editHeader = vi.fn();
const session = { path: PATH, editHeader, flush: vi.fn(async () => {}), holds: () => false } as unknown as PageSession;
let forget = () => {};
const anchor = { current: document.body };

const labels = () => [...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')].map((el) => [el.querySelector("span.flex-1")?.textContent, el.getAttribute("aria-checked")]);
const item = (label: string) => [...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')].find((el) => el.querySelector("span.flex-1")?.textContent === label)!;
const ticked = () => labels().filter(([, checked]) => checked === "true").map(([label]) => label);

/** A vault with a page in a project, each with its `opens` line or none. */
async function vaultWith({ page = "", project = "" }: { page?: string; project?: string } = {}): Promise<MemoryVault> {
  const line = (value: string) => (value ? `opens: ${value}\n` : "");
  const vault = new MemoryVault({ [PROJECT]: `---\ntitle: ToolBIM\ntype: project\n${line(project)}---\nAbout.\n`, [PATH]: `---\ntitle: A\n${line(page)}---\nOne.\n` });
  useWorkspace.setState({ client: vault, notes: await vault.list(), toasts: [] });
  return vault;
}
const show = (path = PATH, onClose = () => {}) => render(<PageOpensMenu path={path} anchor={anchor} onClose={onClose} />);

beforeEach(async () => {
  editHeader.mockClear();
  usePrefs.setState({ pageLinksOpen: "here" });
  await vaultWith();
});
afterEach(() => {
  cleanup();
  forget();
  forget = () => {};
  usePageLayouts.setState({ of: new Map() });
});

describe("Always open in", () => {
  it("offers what is above and the five ways, ticking the one in force", () => {
    show();
    expect(screen.getByRole("menu", { name: "Always open in" })).toBeTruthy();
    expect(labels()).toEqual([
      ["Same as above: Full page", "true"],
      ["Full page", "false"],
      ["Side peek", "false"],
      ["Center peek", "false"],
      ["To the right", "false"],
      ["New tab", "false"],
    ]);
  });

  it("says what is above and from where, and goes there", async () => {
    await vaultWith({ project: "peek-side" });
    const openPath = vi.fn();
    useWorkspace.setState({ openPath });
    show();
    expect(labels()[0]).toEqual(["Same as above: Side peek, from ToolBIM", "true"]);
    fireEvent.click(item("Go to ToolBIM"));
    expect(openPath).toHaveBeenCalledWith(PROJECT, "full");
  });

  it("says when Settings choose, and ticks the page's own when it has one", async () => {
    usePrefs.setState({ pageLinksOpen: "peek-side" });
    await vaultWith({ page: "right" });
    show();
    expect(labels()[0]).toEqual(["Same as above: Side peek, from Settings", "false"]);
    expect(ticked()).toEqual(["To the right"]);
  });

  it("lists the side stack only for a page that says it", async () => {
    await vaultWith({ page: "stack" });
    show();
    expect(ticked()).toEqual(["Side stack"]);
  });

  it("writes the choice of an open page through the page, to its `opens` key", async () => {
    forget = registerPage(session, () => {}, () => {});
    usePageLayouts.setState({ of: new Map([[session, {}]]) });
    const closed = vi.fn();
    show(PATH, closed);
    await act(async () => fireEvent.click(item("To the right")));
    await waitFor(() => expect(editHeader).toHaveBeenLastCalledWith("opens", "right"));
    expect(usePageLayouts.getState().of.get(session)).toEqual({ opens: "right" });
    expect(closed).toHaveBeenCalled();
  });

  it("writes and clears the choice of a page that is not open", async () => {
    const vault = await vaultWith();
    show();
    await act(async () => fireEvent.click(item("To the right")));
    await waitFor(() => expect(ticked()).toEqual(["To the right"]));
    expect((await vault.read(PATH)).text).toContain("\nopens: right\n");
    await act(async () => fireEvent.click(item("Same as above: Full page")));
    await waitFor(() => expect(ticked()).toEqual(["Same as above: Full page"]));
    expect((await vault.read(PATH)).text).not.toContain("opens");
  });

  it("counts a word it does not know as none, and leaves it when what is ticked is picked", async () => {
    const vault = await vaultWith({ page: "popup" });
    const before = (await vault.read(PATH)).text;
    show();
    expect(ticked()).toEqual(["Same as above: Full page"]);
    await act(async () => fireEvent.click(item("Same as above: Full page")));
    expect((await vault.read(PATH)).text).toBe(before);
  });

  it("speaks of the pages inside for a project, and offers its way to those with their own", async () => {
    const vault = await vaultWith({ project: "peek-side", page: "tab" });
    show(PROJECT);
    expect(screen.getByRole("menu", { name: "Pages inside open in" })).toBeTruthy();
    await act(async () => fireEvent.click(item("Use it for 1 page inside too")));
    await waitFor(async () => expect((await vault.read(PATH)).text).not.toContain("opens"));
    expect((await vault.read(PROJECT)).text).toContain("\nopens: peek-side\n");
  });

  it("is a submenu of the page's menu and of its row in the sidebar, as the vault says when it opens", async () => {
    const note = (path: string) => useWorkspace.getState().notes.find((n) => n.path === path)!;
    const row = { kind: "note", path: PATH, note: note(PATH), title: "A", depth: 1 } as unknown as SideRow;
    const around = { picked: false, picking: false, projects: [], pick: () => {}, rename: () => {} };
    for (const items of [pageMenuEntries({ note: note(PATH), smart: false, hasMap: false, sourceOpen: false }), rowMenu(row, around)]) {
      await vaultWith({ project: "right" });
      render(<Menu label="Row" items={items}>…</Menu>);
      fireEvent.click(screen.getByRole("button", { name: "Row" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Always open in" }));
      expect(within(screen.getByRole("menu", { name: "Always open in" })).getByRole("menuitemcheckbox", { name: "Same as above: To the right, from ToolBIM" }).getAttribute("aria-checked")).toBe("true");
      cleanup();
      await vaultWith();
    }
  });

  it("opens when the palette asks for this page's menu, and not for another page's", () => {
    const open = vi.fn();
    function Bar({ path }: { path: string }) {
      const ref = useRef<HTMLDivElement>(null);
      useAskedPageOpens(path, ref, open);
      return <div ref={ref} />;
    }
    render(<Bar path={PATH} />);
    act(() => askPageOpens("library/other.md"));
    expect(open).not.toHaveBeenCalled();
    act(() => askPageOpens(PATH));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("draws nothing for a page that is not in the vault", () => {
    render(<PageOpensMenu path="library/other.md" anchor={anchor} onClose={() => {}} />);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
