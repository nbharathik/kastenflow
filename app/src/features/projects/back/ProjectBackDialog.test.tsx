// Taking a project back to a day: the window says what would change before
// anything does, asks again when the day changes, and tells what stopped it.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { addDays, dateOf, dayFrom } from "../../../lib/dates";
import type { ProjectBack, VaultRestore } from "../../../lib/vault/types";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import ProjectBackDialog from "./ProjectBackDialog";
import { useBackRequest } from "./request";

const NOTHING: ProjectBack = { rev: "r", at: 0, changed: [], returning: [], away: [], staying: [] };

class Vault extends MemoryVault {
  back = vi.fn(async (_project: string, _until: number): Promise<ProjectBack> => NOTHING);
  done = vi.fn(async (_project: string, _until: number): Promise<VaultRestore> => ({ written: [], trashed: [], commit: "c1" }));
  override projectBack(project: string, until: number) {
    return this.back(project, until);
  }
  override restoreProjectTo(project: string, until: number) {
    return this.done(project, until);
  }
}

let vault: Vault;

beforeEach(async () => {
  localStorage.clear();
  vault = new Vault({ "projects/trip/_project.md": "---\nid: 01TRIP\ntitle: Seaside trip\ntype: project\n---\n" });
  useWorkspace.setState({ toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  useBackRequest.setState({ project: "trip" });
});

afterEach(() => {
  cleanup();
  useBackRequest.setState({ project: null });
});

const take = () => screen.getByRole("button", { name: "Take it back" }) as HTMLButtonElement;

describe("taking a project back to a day", () => {
  it("says every kind of change first, then does it for the end of that day", async () => {
    const paths = (names: string[]) => names.map((n) => `projects/trip/pages/${n}.md`);
    vault.back.mockResolvedValue({ ...NOTHING, changed: paths(["plan"]), returning: paths(["old"]), away: paths(["new"]), staying: ["library/packing.md"] });
    render(<ProjectBackDialog />);
    expect(take().disabled).toBe(true);
    await screen.findByText("Get the text they had (1)");
    for (const words of ["pages/plan", "Come back (1)", "pages/old", "Made since, go to the trash (1)", "pages/new", "Moved since, stay where they are (1)", "library/packing"]) expect(screen.getByText(words)).toBeTruthy();
    expect(vault.done).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(take()));
    const end = dateOf(addDays(dayFrom(-1), 1)).getTime() - 1;
    expect(vault.done).toHaveBeenCalledWith("trip", end);
    expect(useBackRequest.getState().project).toBeNull();
    expect(useWorkspace.getState().toasts.at(-1)?.text).toContain("“Seaside trip” is as it was on");
  });

  it("has nothing to do when the project is as it was, and says why a day cannot be reached", async () => {
    render(<ProjectBackDialog />);
    await screen.findByText(/Nothing to take back/);
    expect(take().disabled).toBe(true);
    cleanup();
    vault.back.mockRejectedValue(new Error("The history does not go back that far"));
    render(<ProjectBackDialog />);
    expect((await screen.findByRole("alert")).textContent).toContain("does not go back that far");
    expect(take().disabled).toBe(true);
  });
});
