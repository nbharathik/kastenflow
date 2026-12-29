// A new, empty page has over its title what it can have, and nothing on where
// it is: the path says that, and "Move to…" is in its menu. A new page made from
// a page in a project lands in that project.

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useShell } from "../../../lib/store";
import { newPageHere } from "../overlays/commands";
import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { NotePage } from "./NotePage";

const SEED = {
  "projects/trip/_project.md": "---\ntitle: Seaside trip\ntype: project\n---\nPlans.\n",
  "projects/trip/pages/plan.md": "---\ntitle: Plan\n---\nDay one.\n",
  "library/blank.md": "---\ntitle: Blank\n---\n",
  "projects/trip/pages/empty.md": "---\ntitle: Empty\n---\n",
};

let vault: MemoryVault;
beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault(SEED);
  useShell.setState({ moving: null, panels: [] });
  useWorkspace.setState({ place: { view: "home" }, back: [], forward: [], toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
});
afterEach(cleanup);

describe("placing pages", () => {
  it("says over an empty page's title what it can have, the same in a project and out of one", async () => {
    for (const path of ["projects/trip/pages/empty.md", "library/blank.md"]) {
      render(<NotePage client={vault} path={path} />);
      const first = await screen.findByRole("button", { name: "Add icon" }, { timeout: 20_000 });
      const words = [...first.parentElement!.querySelectorAll("button")].map((b) => b.textContent?.trim());
      expect(words).toEqual(["Add icon", "Add cover", "Add property", "Add tag"]);
      cleanup();
    }
  });

  it("makes a new page in the project of the page open", async () => {
    await act(async () => useWorkspace.getState().openPath("projects/trip/pages/plan.md"));
    await act(async () => newPageHere());
    // A draft until its first input, which makes it in that project.
    const draft = useWorkspace.getState().place.path!;
    expect(draft).toMatch(/^draft:/);
    await act(async () => void (await useWorkspace.getState().client!.rename(draft, "Packing list")));
    await expect.poll(() => useWorkspace.getState().place.path ?? "").toMatch(/^projects\/trip\/pages\//);
  });
});
