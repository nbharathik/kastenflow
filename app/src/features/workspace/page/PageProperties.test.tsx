// A page's properties and tags under its title: no line while it has none, the
// same typed editors as in the right panel, and "Add" in the page's menu or over
// the title of an empty page starts one.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useShell } from "../../../lib/store";
import { MemoryVault } from "../preview/memory-vault";
import { PaneContext } from "../pane-context";
import { useWorkspace } from "../store";
import { addAtTop, type TopPart } from "./at-top";
import { NotePage } from "./NotePage";

const SEED = {
  "tags/paper.yaml": "name: paper\ncolor: blue\nproperties:\n  - {key: status, type: select, options: [Idea, Drafting]}\n  - {key: venue, type: text}\n",
  "library/draft.md": "---\ntitle: Draft\ntags: [paper]\nprops:\n  status: Idea\n  mood: calm\n---\nIntro.\n",
  "library/plain.md": "---\ntitle: Plain\n---\nNothing else.\n",
  "library/blank.md": "---\ntitle: Blank\n---\n",
  "library/loose.md": "---\ntitle: Loose\ntags: [paper]\n---\nWords.\n",
};

let vault: MemoryVault;
const text = async (path: string) => (await vault.read(path)).text;
const add = (path: string, part: TopPart) => act(async () => addAtTop(path, part));

async function open(path: string) {
  useWorkspace.setState({ place: { view: "home" }, back: [], forward: [], toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  useWorkspace.getState().openPath(path);
  useShell.setState({ panels: [] });
  render(<NotePage client={vault} path={path} />);
  const editor = await screen.findByTestId("page-editor", {}, { timeout: 20_000 });
  await expect.poll(() => editor.querySelector(".ProseMirror") !== null, { timeout: 20_000 }).toBe(true);
}

beforeEach(() => {
  localStorage.clear();
  vault = new MemoryVault(SEED);
});
afterEach(cleanup);

describe("properties under the title", () => {
  it("shows tags, the tag's typed properties and the others, and saves an edit", async () => {
    await open("library/draft.md");
    const props = screen.getByRole("region", { name: "Properties" });
    fireEvent.click(within(props).getByRole("button", { name: "Properties" }));
    expect(within(screen.getByRole("region", { name: "Tags" })).getByRole("button", { name: "Remove tag paper" })).toBeTruthy();
    const status = (await within(props).findByRole("combobox", { name: "status" })) as HTMLSelectElement;
    expect(status.value).toBe("Idea");
    expect((within(props).getByLabelText("mood") as HTMLInputElement).value).toBe("calm");
    expect(screen.queryByRole("button", { name: /Add property/ })).toBeTruthy();

    await act(async () => fireEvent.change(status, { target: { value: "Drafting" } }));
    await expect.poll(() => text("library/draft.md")).toContain("status: Drafting");
  });

  it("stays hidden on a page without any, until one is added from its menu", async () => {
    await open("library/plain.md");
    expect(screen.queryByRole("region", { name: "Properties" })).toBeNull();
    // Nothing waits under the pointer over the title: the menu has it.
    expect(screen.queryByRole("button", { name: /Add property/ })).toBeNull();
    await add("library/plain.md", "property");
    const props = screen.getByRole("region", { name: "Properties" });
    const form = within(props).getByRole("form", { name: "New property" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Property name" }), { target: { value: "source" } });
    fireEvent.change(within(form).getByRole("textbox", { name: "Property value" }), { target: { value: "Library" } });
    await act(async () => fireEvent.submit(form));
    await expect.poll(() => text("library/plain.md")).toMatch(/props:\n {2}source: Library\n/);
    expect((await within(screen.getByRole("region", { name: "Properties" })).findByLabelText("source")) as HTMLInputElement).toBeTruthy();
    expect(await text("library/plain.md")).toContain("Nothing else.\n");
  });

  it("goes away again when Add property is cancelled", async () => {
    await open("library/blank.md");
    // An empty page says over its title what it can have.
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Add property/ })));
    fireEvent.click(within(screen.getByRole("form", { name: "New property" })).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("region", { name: "Properties" })).toBeNull();
  });

  it("shows for what a tag brings, also while it is empty", async () => {
    await open("library/loose.md");
    const line = await screen.findByRole("button", { name: "Properties", expanded: false });
    expect(line.getAttribute("aria-description")).toBe("Empty");
    fireEvent.click(line);
    expect(within(screen.getByRole("region", { name: "Properties" })).getByRole("combobox", { name: "status" })).toBeTruthy();
  });
});

describe("tags under the title", () => {
  it("get a line with the first one, and lose it when that is not named", async () => {
    await open("library/plain.md");
    expect(screen.queryByRole("region", { name: "Tags" })).toBeNull();
    await add("library/plain.md", "tag");
    const field = within(screen.getByRole("region", { name: "Tags" })).getByRole("combobox", { name: "Add tag" });
    expect(document.activeElement).toBe(field);
    await act(async () => fireEvent.keyDown(field, { key: "Escape" }));
    expect(screen.queryByRole("region", { name: "Tags" })).toBeNull();
    await add("library/plain.md", "tag");
    fireEvent.change(screen.getByRole("combobox", { name: "Add tag" }), { target: { value: "sea" } });
    await act(async () => fireEvent.keyDown(screen.getByRole("combobox", { name: "Add tag" }), { key: "Enter" }));
    await expect.poll(() => text("library/plain.md")).toMatch(/tags: \[sea\]/);
    expect(within(screen.getByRole("region", { name: "Tags" })).getByRole("button", { name: "sea" })).toBeTruthy();
  });

  it("add an icon and a cover the same way, with the others to choose from open beside it", async () => {
    await open("library/plain.md");
    await add("library/plain.md", "icon");
    await expect.poll(() => text("library/plain.md")).toMatch(/icon: \S/);
    expect(await screen.findByRole("dialog", { name: "Page icon" })).toBeTruthy();
    await add("library/plain.md", "cover");
    await expect.poll(() => text("library/plain.md")).toMatch(/cover: \S/);
    expect(await screen.findByRole("dialog", { name: "Page cover" })).toBeTruthy();
  });

  it("go to the pane in use when two show the page", async () => {
    await open("library/plain.md");
    useWorkspace.setState((s) => ({ layout: { ...s.layout, focus: "elsewhere" } }));
    render(
      <PaneContext value="other">
        <NotePage client={vault} path="library/plain.md" />
      </PaneContext>,
    );
    await add("library/plain.md", "tag");
    expect(screen.getAllByRole("region", { name: "Tags" })).toHaveLength(1);
  });
});
