// A layout on a project's page: one write, one Undo, nothing typed lost.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { undoLast } from "../../workspace/undo";
import { applyLayout } from "./apply";
import { LayoutChoices } from "./LayoutPicker";

const PATH = "projects/trip/_project.md";
const TEXT = "---\ntitle: Trip\nodd:   key\n---\n# Notes\n\n*  odd   bullet\n";
let vault: MemoryVault;

const text = async () => (await vault.read(PATH)).text;
const project = () => noteAt(useWorkspace.getState().notes, PATH)!;

beforeEach(async () => {
  vault = new MemoryVault({ [PATH]: TEXT, "projects/trip/pages/plan.md": "---\ntitle: Plan\n---\nPlan\n", "projects/trip/pages/budget.md": "---\ntitle: Budget\n---\n" });
  useWorkspace.setState({ toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
});
afterEach(cleanup);

describe("a layout on a project's page", () => {
  it("puts the views in, and Undo writes the text back", async () => {
    const write = vi.spyOn(vault, "saveBody");
    expect(await applyLayout(project(), "board-notes")).toBe(true);
    expect(write).toHaveBeenCalledTimes(1);
    expect(await text()).toContain("![[Trip#view:Board]]\n\n<!-- column -->\n\n# Notes\n\n*  odd   bullet\n");
    expect(await text()).toContain("odd:   key\n");
    expect(await applyLayout(project(), "board-notes")).toBe(false);
    expect(write).toHaveBeenCalledTimes(1);
    await undoLast();
    expect((await text()).endsWith("---\n# Notes\n\n*  odd   bullet\n")).toBe(true);
  });

  it("leaves a page alone that was written in since", async () => {
    await applyLayout(project(), "sub-pages");
    expect(await text()).toContain("[[Plan]]");
    const now = await vault.read(PATH);
    await vault.saveBody(PATH, "Written since\n", now.hash);
    await undoLast();
    expect(await text()).toContain("Written since\n");
  });

  it("is picked from the pictures with the arrows", async () => {
    render(<LayoutChoices project={project()} />);
    const [first, second] = screen.getAllByRole("button");
    first!.focus();
    fireEvent.keyDown(first!, { key: "ArrowRight" });
    expect(document.activeElement).toBe(second);
    fireEvent.click(second!);
    await vi.waitFor(async () => expect(await text()).toContain("![[Trip#view:Timeline]]"));
  });
});
