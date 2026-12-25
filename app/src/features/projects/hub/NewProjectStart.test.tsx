// The line in an empty project's page: what it offers, what a choice does, and
// when it goes away.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SetupInfo } from "../../../lib/vault/project-types";
import type { VaultClient } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { NewProjectStart } from "./NewProjectStart";
import { projectNote } from "./test-support";

const setupOf = (id: string, name: string, saved = false): SetupInfo => ({ id, icon: "🔬", name, summary: `What ${name} is`, files: [], tags: [], saved });
const page = projectNote("thesis", "Thesis", { words: 0 });

function mount(notes = [page]) {
  const client = {
    label: "test-vault",
    listSetups: vi.fn(async () => [setupOf("research", "Research"), setupOf("saved:kit", "Trip kit", true)]),
    previewSetup: vi.fn(async () => ({ projectPath: page.path, home: page.path, create: [], keep: [], props: [] })),
    applySetup: vi.fn(async () => ({ projectPath: page.path, home: page.path, written: [], kept: [], commit: "abc" })),
    list: vi.fn(async () => [page]),
  };
  useWorkspace.setState({ client: client as unknown as VaultClient, notes, toasts: [] });
  render(<NewProjectStart project={page} />);
  return client;
}
const line = () => screen.queryByRole("group", { name: "Start from" });

afterEach(cleanup);

describe("what an empty project can start from", () => {
  it("says the project is ready, and offers the setups, the person's own, all of them and the layouts", async () => {
    mount();
    await screen.findByRole("group", { name: "Start from" });
    expect(line()!.textContent).toMatch(/^Your project is ready/);
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["🔬Research", "🔬Trip kit", "More setups…", "Page layout…", "Hide these suggestions"]);
  });

  it("adds a setup to the project that is there, with one Undo", async () => {
    const client = mount();
    fireEvent.click(await screen.findByRole("button", { name: "Research" }));
    await waitFor(() => expect(client.applySetup).toHaveBeenCalledWith("research", { kind: "existing", folder: "thesis" }));
    await waitFor(() => expect(useWorkspace.getState().toasts.at(-1)?.text).toBe("Added Research to “Thesis”"));
    expect(useWorkspace.getState().toasts.at(-1)?.action?.label).toBe("Undo");
  });

  it("goes with its cross, with the first words and with the first page", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Hide these suggestions" }));
    expect(line()).toBeNull();
    cleanup();
    mount();
    await screen.findByRole("group", { name: "Start from" });
    act(() => useWorkspace.setState({ notes: [{ ...page, words: 3 }] }));
    expect(line()).toBeNull();
    act(() => useWorkspace.setState({ notes: [page, projectNote("thesis", "Plan", { path: "projects/thesis/pages/Plan.md", kind: "page" })] }));
    expect(line()).toBeNull();
  });

  it("opens the dialog with what each one makes", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "More setups…" }));
    expect(await screen.findByRole("dialog", { name: "Start “Thesis” from a setup" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Rename the setup “Trip kit”" })).toBeTruthy();
  });
});
