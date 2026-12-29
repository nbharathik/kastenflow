// The sidebar's page tree from the keyboard: arrows move between rows,
// Right opens a row and steps in, Left closes it and steps out, and what the
// letters do to a page is what its menu does.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../../features/workspace/preview/memory-vault";
import { useWorkspace } from "../../features/workspace/store";
import { derive } from "../../features/workspace/store-layout";
import { initialLayout } from "../../features/workspace/tabs";
import { AppShell } from "../AppShell";
import { current, key, noRow, row } from "./test-tree";
import { forgetTree } from "./tree-state";

const SEED = {
  "library/alpha.md": "---\nid: 01K5Y2WE1C0MEPAGE00000000A\ntitle: Alpha\n---\nA.\n",
  "library/alpha-child.md": "---\ntitle: Alpha child\nparent: 01K5Y2WE1C0MEPAGE00000000A\n---\nInside.\n",
  "library/beta.md": "---\ntitle: Beta\n---\nB.\n",
};

let vault: MemoryVault;

beforeEach(() => {
  localStorage.clear();
  forgetTree();
  vault = new MemoryVault(SEED);
  useWorkspace.setState({ ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
});
afterEach(cleanup);

async function open() {
  render(<AppShell connect={async () => ({ client: vault })} />);
  await screen.findByRole("treeitem", { name: "Alpha" });
  // From the header of the Pages, whatever is open.
  await key("End");
  await key("ArrowUp");
}

describe("the page tree from the keyboard", () => {
  it("moves between rows and opens and closes them with the arrows", async () => {
    await open();
    expect(current()).toBe("Alpha");
    expect(row("Alpha").getAttribute("aria-expanded")).toBe("false");
    expect(row("Beta").hasAttribute("aria-expanded")).toBe(false);
    await key("ArrowRight");
    expect(row("Alpha").getAttribute("aria-expanded")).toBe("true");
    await key("ArrowRight");
    expect(current()).toBe("Alpha child");
    await key("ArrowDown");
    expect(current()).toBe("Beta");
    await key("ArrowUp");
    await key("ArrowLeft");
    expect(current()).toBe("Alpha");
    await key("ArrowLeft");
    expect(row("Alpha").getAttribute("aria-expanded")).toBe("false");
    expect(noRow("Alpha child")).toBe(true);
    await key("ArrowLeft");
    expect(current()).toBe("Pages");
  });

  it("keeps a new title when the person clicks elsewhere, and the old one on Escape", async () => {
    await open();
    const field = () => screen.getByRole("textbox", { name: "New title for Alpha" });
    await key("F2");
    fireEvent.change(field(), { target: { value: "Gone" } });
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(row("Alpha")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("tree"));
    await key("F2");
    fireEvent.change(field(), { target: { value: "Apple" } });
    field().blur();
    await waitFor(() => expect(row("Apple")).toBeTruthy());
    expect((await vault.read("library/alpha.md").catch(() => vault.read("library/apple.md"))).text).toContain("title: Apple");
  });
});
