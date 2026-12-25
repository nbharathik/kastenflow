import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FoundNotes } from "../../lib/vault/search-types";
import { usePeek } from "../peek/store";
import { usePageJump } from "../workspace/page/jump";
import { usePlaceRequests } from "../workspace/place-requests";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { SearchView } from "./SearchView";

const many = Array.from({ length: 6 }, (_, i) => `Line ${i} of the tent.`).join("\n\n");
const SEED = {
  "library/camp.md": `---\ntitle: Camping list\ntags: [gear]\n---\n${many}\n`,
  "library/walk.md": "---\ntitle: Tent walk\n---\nA walk past the lake.\n",
  "library/lake.md": "---\ntitle: Lake\n---\nNothing here.\n",
};

let vault: MemoryVault;
const field = () => screen.getByRole<HTMLInputElement>("combobox", { name: "Search everything" });
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const rows = () => screen.queryAllByRole("row").map((row) => row.querySelector(".ui-row-title")?.textContent);

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault(SEED);
  await useWorkspace.getState().connect({ client: vault });
  usePageJump.setState({ jump: null });
  usePeek.setState({ peek: null });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("searching everything", () => {
  it("lists the pages with the sentences found in them, and unfolds the rest", async () => {
    render(<SearchView />);
    type("tent");
    await expect.poll(rows).toEqual(["Tent walk", "Camping list", "Line 0 of the tent.", "Line 1 of the tent.", "Line 2 of the tent.", "3 more in this page"]);
    expect([...document.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["Tent", "tent", "tent", "tent"]);
    fireEvent.click(screen.getByText("3 more in this page"));
    expect(rows()).toContain("Line 5 of the tent.");
    fireEvent.click(screen.getByText("Show fewer"));
    expect(rows()).not.toContain("Line 5 of the tent.");
  });

  it("picks pages, not their sentences, for one thing done to all", async () => {
    render(<SearchView />);
    type("tent");
    await expect.poll(() => rows().length).toBe(6);
    const boxes = screen.getAllByRole("checkbox", { name: /^Pick / });
    expect(boxes.length).toBeLessThan(6);
    fireEvent.click(boxes[0]!);
    expect(await screen.findByRole("toolbar", { name: /picked|selected|page/i })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("grid", { name: "Found" }), { key: "Escape" });
    expect(boxes[0]!.getAttribute("aria-checked")).toBe("false");
  });

  it("opens a hit at its sentence from the field, and keeps the search", async () => {
    render(<SearchView />);
    type("tent");
    await expect.poll(() => rows().length).toBe(6);
    const openPath = vi.spyOn(useWorkspace.getState(), "openPath").mockImplementation(() => {});
    for (let i = 0; i < 3; i++) fireEvent.keyDown(field(), { key: "ArrowDown" });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(openPath).toHaveBeenCalledWith("library/camp.md", "here");
    expect(usePageJump.getState().jump).toMatchObject({ path: "library/camp.md", near: "Line 1 of the tent." });
    // With the field emptied, it is offered again.
    type("");
    expect(await screen.findByText("Searched lately")).toBeTruthy();
    expect(rows()).toEqual(["tent"]);
  });

  it("starts in its field, but leaves the keys with someone who goes along the tabs", () => {
    render(
      <div role="tablist">
        <button role="tab">A tab</button>
      </div>,
    );
    const view = render(<SearchView />);
    expect(document.activeElement).toBe(field());
    view.unmount();
    screen.getByRole("tab").focus();
    render(<SearchView />);
    expect(document.activeElement).toBe(screen.getByRole("tab"));
  });

  it("replaces what is looked for in a dialog of its own, without the filters", async () => {
    render(<SearchView />);
    type("tag:gear tent");
    await expect.poll(() => rows().length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    const dialog = await screen.findByRole("dialog", { name: "Replace in many pages" });
    expect(dialog.querySelector<HTMLInputElement>("input[aria-label=Find]")?.value).toBe("tent");
  });

  it("goes from hit to hit with F3", async () => {
    render(<SearchView />);
    type("tent");
    await expect.poll(() => rows().length).toBe(6);
    const current = () => document.querySelector("[data-current] .ui-row-title")?.textContent;
    expect(current()).toBe("Tent walk");
    fireEvent.keyDown(field(), { key: "F3" });
    expect(current()).toBe("Line 0 of the tent.");
    fireEvent.keyDown(field(), { key: "F3", shiftKey: true });
    fireEvent.keyDown(field(), { key: "g", ctrlKey: true, shiftKey: true });
    expect(current()).toBe("Line 2 of the tent.");
  });

  it("shows a hit beside, and closes it", async () => {
    render(<SearchView />);
    type("tent");
    await expect.poll(() => rows().length).toBe(6);
    const list = screen.getByRole("grid", { name: "Found" });
    act(() => list.focus());
    fireEvent.keyDown(list, { key: " " });
    expect(usePeek.getState().peek).toEqual({ path: "library/walk.md", mode: "side" });
    fireEvent.keyDown(list, { key: "Escape" });
    expect(usePeek.getState().peek).toBeNull();
  });

  it("writes a filter into the words and takes it out again", async () => {
    render(<SearchView query="tent" />);
    fireEvent.click(await screen.findByRole("button", { name: "Tag: Any tag" }));
    fireEvent.click(await screen.findByRole("option", { name: /#gear/ }));
    expect(field().value).toBe("tent tag:gear");
    await expect.poll(() => rows()[0]).toBe("Camping list");
    fireEvent.click(screen.getByRole("button", { name: "Take out the tag filter" }));
    expect(field().value).toBe("tent");
  });

  it("never shows an older answer over a newer one", async () => {
    const answers = new Map<string, (found: FoundNotes) => void>();
    vi.spyOn(vault, "findNotes").mockImplementation(({ query }) => new Promise((resolve) => answers.set(query, resolve)));
    const found = (title: string): FoundNotes => ({ hits: [{ path: `library/${title}.md`, title, icon: null, kind: "page", project: null, snippet: "", titleMarks: [], snippetMarks: [], heading: null, near: false }], meant: null, more: false });
    render(<SearchView />);
    type("old");
    await expect.poll(() => answers.has("old")).toBe(true);
    type("new");
    await expect.poll(() => answers.has("new")).toBe(true);
    await act(async () => answers.get("new")!(found("newer")));
    await expect.poll(rows).toEqual(["newer"]);
    await act(async () => answers.get("old")!(found("older")));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 200)));
    expect(rows()).toEqual(["newer"]);
  });

  it("names close matches, a better spelling and a search that failed", async () => {
    const find = vi.spyOn(vault, "findNotes").mockResolvedValue({ hits: [{ path: "library/lake.md", title: "Lake", icon: null, kind: "page", project: null, snippet: "", titleMarks: [], snippetMarks: [], heading: null, near: true }], meant: "lake", more: false });
    render(<SearchView query="laek" />);
    expect(await screen.findByRole("heading", { name: "Close matches" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "“lake”" }));
    expect(field().value).toBe("lake");
    find.mockRejectedValue(new Error("The index is being made"));
    type("lakes");
    expect((await screen.findByRole("alert")).textContent).toContain("The index is being made");
    find.mockRestore();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await expect.poll(() => screen.queryByRole("alert")).toBeNull();
  });

  it("offers a new page when nothing was found", async () => {
    render(<SearchView query="zebra tag:gear" />);
    const create = vi.spyOn(useWorkspace.getState(), "create").mockResolvedValue(null);
    fireEvent.click(await screen.findByRole("button", { name: "New page “zebra”" }));
    expect(create).toHaveBeenCalledWith({ kind: "page", title: "zebra" });
    fireEvent.click(screen.getByRole("button", { name: "Take out the filters" }));
    expect(field().value).toBe("zebra");
  });
});

describe("what is on whiteboards and in diagrams", () => {
  const board = JSON.stringify({ nodes: [{ id: "s1", type: "text", text: "Marmot burrow", x: 0, y: 0, width: 200, height: 100 }], edges: [] });
  const cell = '<mxCell id="b1" value="Marmot box" vertex="1" parent="1"><mxGeometry x="40" y="60" width="120" height="50" as="geometry"/></mxCell>';
  const drawing = `<mxfile><diagram id="p" name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cell}</root></mxGraphModel></diagram></mxfile>`;

  it("comes below the pages, and opens at the very thing", async () => {
    vault = new MemoryVault({ ...SEED, "library/burrows.canvas": board });
    const drawn = await vault.createDiagram("Burrows", null, drawing);
    await useWorkspace.getState().connect({ client: vault });
    render(<SearchView />);
    type("marmot");
    const list = await screen.findByRole("region", { name: "On whiteboards and in diagrams" });
    expect(screen.queryByText(/Nothing found/)).toBeNull();
    const openPath = vi.spyOn(useWorkspace.getState(), "openPath").mockImplementation(() => {});
    fireEvent.click(await within(list).findByText("Marmot burrow"));
    expect(openPath).toHaveBeenLastCalledWith("library/burrows.canvas", "here");
    expect(usePlaceRequests.getState().board).toMatchObject({ path: "library/burrows.canvas", node: "s1" });
    fireEvent.click(within(list).getByText("Marmot box"));
    expect(openPath).toHaveBeenLastCalledWith(drawn, "here");
    expect(usePlaceRequests.getState().diagram).toMatchObject({ path: drawn, place: { page: 0, x: 40, y: 60 } });
  });
});
