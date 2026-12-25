// The one line in an empty project's page: what it offers, what a choice does, and
// when it goes away.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SetupInfo } from "../../../lib/vault/project-types";
import type { VaultClient } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { foldHome } from "../home-fold";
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
const open = () => fireEvent.click(screen.getByRole("button", { name: "Start from…" }));

afterEach(cleanup);

describe("what an empty project can start from", () => {
  it("is one button: the setups, the person's own, the layouts and the home are behind it", async () => {
    mount();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(line()!.textContent).toBe("Write below, or start from…");
    foldHome("thesis", true);
    open();
    await screen.findByRole("menuitem", { name: "Research" });
    expect(screen.getAllByRole("menuitem").map((b) => b.textContent)).toEqual(["🔬Research", "🔬Trip kit", "See what each one makes…", "Board + notes", "Timeline + tasks", "Show the project home"]);
  });

  it("adds a setup to the project that is there, with one Undo", async () => {
    const client = mount();
    open();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Research" }));
    await waitFor(() => expect(client.applySetup).toHaveBeenCalledWith("research", { kind: "existing", folder: "thesis" }));
    await waitFor(() => expect(useWorkspace.getState().toasts.at(-1)?.text).toBe("Added Research to “Thesis”"));
    expect(useWorkspace.getState().toasts.at(-1)?.action?.label).toBe("Undo");
  });

  it("offers only the layouts once the project has a page", async () => {
    mount([page, projectNote("thesis", "Plan", { path: "projects/thesis/pages/Plan.md", kind: "page" })]);
    foldHome("thesis", false);
    open();
    expect(screen.getAllByRole("menuitem").map((b) => b.textContent)).toEqual(["Board + notes", "Timeline + tasks", "Sub-pages in two columns"]);
  });

  it("is not there on a locked page", () => {
    const locked = { ...page, locked: true };
    useWorkspace.setState({ notes: [locked] });
    render(<NewProjectStart project={locked} />);
    expect(line()).toBeNull();
  });

  it("opens the dialog with what each one makes", async () => {
    mount();
    open();
    fireEvent.click(await screen.findByRole("menuitem", { name: "See what each one makes…" }));
    expect(await screen.findByRole("dialog", { name: "Start “Thesis” from a setup" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Rename the setup “Trip kit”" })).toBeTruthy();
  });
});
