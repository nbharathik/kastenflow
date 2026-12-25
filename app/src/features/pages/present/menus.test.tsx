// Present, the smart layout and a deck of the sections, reached from the page
// menu and from the palette.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { usePlugins } from "../../../plugins/registry";
import { fetchPutOff } from "../../../lib/later";
import { TopBar } from "../../../shell/TopBar";
import { COMMANDS } from "../../workspace/overlays/commands";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { KEY_SECTIONS } from "../../shortcuts/catalog";

const PATH = "library/talk.md";
const said = () => useWorkspace.getState().toasts.map((t) => t.text).join(" ");
const run = (id: string) => COMMANDS.find((c) => c.id === id)!.run();

// Fetched with the first page, a moment after the window.
beforeAll(fetchPutOff);
beforeEach(async () => {
  localStorage.clear();
  // The smart layout row is offered once smart pages are on (they start off).
  usePlugins.setState({ on: { smart: true } });
  await useWorkspace.getState().connect({ client: new MemoryVault({ [PATH]: "---\ntitle: Talk\n---\nOne.\n\n---\n\nTwo.\n" }) });
  useWorkspace.getState().openPath(PATH);
  useWorkspace.setState({ toasts: [] });
});
afterEach(() => {
  cleanup();
  usePlugins.setState({ on: {} });
});

describe("the page menu", () => {
  const menu = () => {
    render(<TopBar pane={useWorkspace.getState().layout.panes[0]!} first />);
    fireEvent.click(screen.getByRole("button", { name: "Page options" }));
    return screen.getByRole("menu", { name: "Page options" });
  };

  /** Opens the submenu `name` of the page menu. */
  const sub = async (name: string) => {
    menu();
    // The entries come a moment after the menu, the first time.
    fireEvent.click(await screen.findByRole("menuitem", { name }));
    return screen.getByRole("menu", { name });
  };

  it("offers to present the page and make a deck of its sections under Present & export, and the smart layout under View", async () => {
    const present = await sub("Present & export");
    expect(within(present).getByRole("menuitem", { name: "Present this page" })).toBeTruthy();
    expect(within(present).getByRole("menuitem", { name: "Turn sections into a deck" })).toBeTruthy();
    cleanup();
    const view = await sub("View");
    const layout = within(view).getByRole("menuitemcheckbox", { name: "Sections layout" });
    expect(layout.getAttribute("aria-checked")).toBe("false");
    // A smart page has its own row, with the same words nowhere else.
    expect(within(view).getByRole("menuitemcheckbox", { name: "Smart layout" }).getAttribute("aria-checked")).toBe("false");
    // They sit with the folding of sections.
    const labels = [...view.querySelectorAll('[role^="menuitem"]')].map((item) => item.textContent ?? "");
    const at = (label: string) => labels.findIndex((text) => text.includes(label));
    expect(at("Sections layout")).toBeLessThan(at("Fold all sections"));
    expect(at("Smart layout")).toBeLessThan(at("Fold all sections"));
  });

  it("says how to make slides when the page is not open to present (nothing to show)", async () => {
    const options = await sub("Present & export");
    fireEvent.click(within(options).getByRole("menuitem", { name: "Present this page" }));
    expect(said()).toContain("Nothing to present yet");
  });
});

describe("the palette", () => {
  it("has a command for each, listed with the other page commands for keys", () => {
    for (const id of ["present-page", "smart-layout", "smart-page-layout", "smart-page-flip", "smart-page-history", "sections-deck", "fold-sections", "unfold-sections"]) {
      expect(COMMANDS.some((c) => c.id === id), id).toBe(true);
      expect(KEY_SECTIONS.flatMap((s) => s.ids), id).toContain(id);
    }
    expect(COMMANDS.find((c) => c.id === "present-page")!.label).toBe("Present this page");
  });

  it("presents the open page, saying so when there is nothing to show, and does nothing off a page", () => {
    act(() => run("present-page"));
    expect(said()).toContain("Nothing to present yet");
    useWorkspace.setState({ toasts: [] });
    useWorkspace.getState().go({ view: "home" });
    act(() => run("present-page"));
    act(() => run("smart-layout"));
    act(() => run("sections-deck"));
    expect(said()).toBe("");
  });
});
