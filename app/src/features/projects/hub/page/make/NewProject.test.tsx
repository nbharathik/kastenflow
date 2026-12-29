// A new project: Enter on its name makes it, a picture makes it with its pages, as one change.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { initialLayout } from "../../../../workspace/tabs";
import { MemoryVault } from "../../../../workspace/preview/memory-vault";
import { useWorkspace } from "../../../../workspace/store";
import { derive } from "../../../../workspace/store-layout";
import { useImportJob } from "../../../../import/job";
import { bringsOf, NewProject } from "./NewProject";

const state = () => useWorkspace.getState();
let vault: MemoryVault;

async function mount() {
  vault = new MemoryVault({ "library/a.md": "---\ntitle: A\ntype: page\n---\n" });
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), toasts: [] });
  const close = vi.fn();
  render(<NewProject onClose={close} />);
  await screen.findByRole("button", { name: /^Paper/ });
  return close;
}
const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Project name" });
const name = (value: string) => fireEvent.change(field(), { target: { value } });
const paths = async () => (await vault.list()).map((n) => n.path).filter((p) => p.startsWith("projects/")).sort();

afterEach(cleanup);

describe("a new project", () => {
  it("has the caret in its name, and Enter makes it empty at once", async () => {
    const close = await mount();
    expect(document.activeElement).toBe(field());
    name("Boat");
    fireEvent.submit(field().form!);
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(await paths()).toEqual(["projects/boat/_project.md"]);
    expect(state().place).toEqual({ view: "page", path: "projects/boat/_project.md" });
  });

  it("makes it with what a picture brings, in one call, and opens it", async () => {
    const close = await mount();
    const apply = vi.spyOn(vault, "applySetup");
    name("Lisbon");
    fireEvent.click(screen.getByRole("button", { name: /^Trip/ }));
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(apply.mock.calls).toEqual([["trip", { kind: "new", title: "Lisbon" }]]);
    expect(await paths()).toEqual(["projects/lisbon/_project.md", "projects/lisbon/pages/bookings.md", "projects/lisbon/pages/days.md", "projects/lisbon/pages/packing-list.md"]);
    expect(state().place).toEqual({ view: "page", path: "projects/lisbon/_project.md" });
    expect(state().toasts.at(-1)?.text).toBe("Created “Lisbon” from Trip");
  });

  it("keeps a picture pressed before there is a name, and Enter uses it", async () => {
    const close = await mount();
    const course = screen.getByRole("button", { name: /^Course/ });
    fireEvent.click(course);
    expect(close).not.toHaveBeenCalled();
    expect([course.getAttribute("aria-pressed"), document.activeElement]).toEqual(["true", field()]);
    name("Botany");
    fireEvent.submit(field().form!);
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(await paths()).toContain("projects/botany/pages/course-plan.md");
  });

  it("goes from the name through the pictures with the arrows, the person's own last", async () => {
    vault = new MemoryVault({ "projects/x/_project.md": "---\ntitle: X\ntype: project\n---\n", "projects/x/pages/List.md": "---\ntitle: List\ntype: page\n---\nx\n" });
    await vault.saveProjectSetup("x", "My kit", ["projects/x/pages/List.md"]);
    useWorkspace.setState({ client: vault, notes: await vault.list() });
    render(<NewProject onClose={() => {}} />);
    await screen.findByRole("heading", { name: "Your setups" });
    const starts = within(screen.getByRole("group", { name: "Start with" })).getAllByRole("button");
    expect(starts.map((b) => b.querySelector(".kasten-make-name")!.textContent)).toEqual(["Empty", "Paper", "Talk", "Course", "Experiment", "Trip", "Research", "From a folder", "My kit"]);
    act(() => void fireEvent.keyDown(field(), { key: "ArrowDown" }));
    expect(document.activeElement).toBe(starts[0]);
    act(() => void fireEvent.keyDown(starts[0]!, { key: "ArrowRight" }));
    expect(document.activeElement).toBe(starts[1]);
  });

  it("keeps the name when the vault refuses, and says why", async () => {
    const close = await mount();
    vi.spyOn(vault, "applySetup").mockRejectedValue(new Error("The disk is full"));
    name("Lisbon");
    fireEvent.click(screen.getByRole("button", { name: /^Trip/ }));
    await waitFor(() => expect(state().toasts.at(-1)?.text).toBe("The disk is full"));
    expect([close.mock.calls.length, field().value]).toEqual([0, "Lisbon"]);
  });

  it("takes the name along to the import of a folder", async () => {
    const close = await mount();
    name("Old notes");
    fireEvent.click(screen.getByRole("button", { name: /^From a folder/ }));
    expect(close).toHaveBeenCalled();
    expect(useImportJob.getState()).toMatchObject({ from: "markdown", project: "Old notes" });
    expect(state().place).toEqual({ view: "import" });
  });

  it("says what a setup brings by the names of its files", () => {
    expect(bringsOf(["boards/structure.canvas", "pages/style-sheet.md", "diagrams/flow.drawio", "diagrams/flow.drawio.svg"])).toBe("Structure, style sheet, flow");
  });
});
