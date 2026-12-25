// A view in a page, drawn over a vault: which pages it shows, and that adding,
// taking out and changing it change its text and nothing in the pages.

import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { VaultClient } from "../../lib/vault/types";
import type { PagesViewApi } from "../pages/editor/links";
import { NOTE_DRAG } from "../workspace/drag";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useTags } from "../tags/store";
import { useWorkspace } from "../workspace/store";
import { makeForm, readForm } from "./form";
import { PagesView } from "./PagesView";
import { usePages } from "./use-pages";

const PAGE = "library/plan.md";
const front = (id: string, title: string, more = "") => `---\nid: ${id}\ntitle: ${title}\ntype: page\n${more}---\n`;
const FILES = {
  [PAGE]: `${front("PLAN", "Plan")}Words\n`,
  "library/one.md": `${front("ONE", "One")}First\n`,
  "library/two.md": `${front("TWO", "Two", "props:\n  status: Doing\n")}Second\n`,
  "library/three.md": `${front("THREE", "Three")}Third\n`,
};

/** The editor's side of a view, holding its text. */
function block(text: string, over: Partial<PagesViewApi> = {}) {
  const heard = new Set<() => void>();
  const state = { text };
  const set = (next: string) => {
    state.text = next;
    for (const listener of [...heard]) listener();
  };
  const api: PagesViewApi = {
    source: () => state.text,
    subscribe: (listener) => (heard.add(listener), () => void heard.delete(listener)),
    editable: () => true,
    open: () => true,
    change: (edit) => (set(edit(state.text)), true),
    fresh: false,
    ...over,
  };
  return { api, state, set };
}
const page = () => PAGE;
const links = (text: string) => readForm(text)!.items.map((item) => item.inner);

let vault: MemoryVault;
beforeEach(async () => {
  vault = new MemoryVault({ ...FILES });
  await useWorkspace.getState().connect({ client: vault });
  useWorkspace.setState({ toasts: [] });
});
afterEach(cleanup);

describe("a view in a page", () => {
  it("shows its pages in the links' order, and says what is not here until it comes back", async () => {
    const { api } = block(makeForm("list", ["Two", "Lost", "One"], { name: "Reading" }));
    render(<PagesView api={api} page={page} />);
    expect(screen.getByText("Reading")).toBeTruthy();
    expect(screen.getByText("1 page is not here right now")).toBeTruthy();
    const [two, one] = [screen.getByText("Two"), screen.getByText("One")];
    expect(two.compareDocumentPosition(one) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await act(async () => void (await useWorkspace.getState().create({ kind: "page", title: "Lost" }, false)));
    expect(screen.queryByText("1 page is not here right now")).toBeNull();
  });

  it("puts a page dragged onto it where the pointer is", () => {
    const { api, state } = block(makeForm("list", ["One", "Two"]));
    render(<PagesView api={api} page={page} />);
    const row = screen.getByText("Two").closest<HTMLElement>("[data-row]")!;
    fireEvent.drop(row, { clientY: 0, dataTransfer: { types: [NOTE_DRAG], getData: () => "library/three.md" } });
    expect(links(state.text)).toEqual(["One", "Three", "Two"]);
  });

  it("shows what the tags of its pages calculate", async () => {
    useTags.setState({ schemas: [{ name: "trip", color: null, path: "tags/trip.yaml", views: [], properties: [{ key: "left", type: "formula", options: [], formula: "1 + 2" }] }] });
    vi.spyOn(vault, "tagFormulas").mockResolvedValue({ values: { "library/four.md": { left: 3 } }, problems: {} });
    await act(async () => void (await useWorkspace.getState().create({ kind: "page", title: "Four", tags: ["trip"] }, false)));
    const { api } = block(makeForm("table", ["Four", "One"]));
    render(<PagesView api={api} page={page} />);
    expect(await screen.findByRole("gridcell", { name: "3" })).toBeTruthy();
    expect(vault.tagFormulas).toHaveBeenCalledWith("trip", expect.any(String));
  });

  it("adds picked pages as links, and leaves them as they were", async () => {
    const { api, state } = block(makeForm("list", ["One"]), { fresh: true });
    render(<PagesView api={api} page={page} />);
    fireEvent.click(await screen.findByRole("option", { name: /Three/ }));
    expect(links(state.text)).toEqual(["One", "Three"]);
    expect((await vault.read("library/three.md")).text).toBe(FILES["library/three.md"]);
    // The page it stands in and those in it are not offered.
    expect(screen.queryByRole("option", { name: /Plan/ })).toBeNull();
  });

  it("follows the text when the page's undo changes it", () => {
    const text = makeForm("list", ["One"]);
    const { api, set } = block(text);
    render(<PagesView api={api} page={page} />);
    act(() => set(makeForm("list", ["Two"])));
    expect(screen.queryByText("One")).toBeNull();
    act(() => set(text));
    expect(screen.getByText("One")).toBeTruthy();
  });

  it("refuses changes in a locked page, with the reason", async () => {
    const { api, state } = block(makeForm("list", ["One"]), { fresh: true });
    await vault.setMeta(PAGE, "locked", "true");
    await act(async () => void (await useWorkspace.getState().refresh()));
    render(<PagesView api={api} page={page} />);
    fireEvent.click(await screen.findByRole("option", { name: /Three/ }));
    expect(links(state.text)).toEqual(["One"]);
    expect(useWorkspace.getState().toasts.at(-1)?.text).toContain("This page is locked");
  });
});

describe("what can be done with its pages", () => {
  const pages = (text: string, over?: Partial<PagesViewApi>) => {
    const made = block(text, over);
    const { result } = renderHook(() => usePages(made.api, page));
    return { ...made, now: () => result.current! };
  };

  it("makes a new page under the page it stands in, and links it", async () => {
    const { state, now } = pages(makeForm("list", ["One"]));
    const made = await act(async () => now().source.add("Fresh", { status: "Doing", empty: null }));
    expect(made).toMatchObject({ title: "Fresh", props: { status: "Doing" } });
    expect(made!.parent).toBe("PLAN");
    expect(links(state.text)).toEqual(["One", "Fresh"]);
  });

  it("goes to the view as the page shows it now when the page was read again meanwhile", async () => {
    const text = makeForm("list", ["One"]);
    const old = pages(text, { change: () => false, open: () => false });
    const again = pages(text);
    await act(async () => void (await old.now().source.add("Fresh")));
    expect(links(again.state.text)).toEqual(["One", "Fresh"]);
    expect(old.state.text).toBe(text);
  });

  it("makes no page when the page it stands in is locked", async () => {
    await vault.setMeta(PAGE, "locked", "true");
    await act(async () => void (await useWorkspace.getState().refresh()));
    const before = useWorkspace.getState().notes.length;
    const { state, now } = pages(makeForm("list", ["One"]));
    expect(await act(async () => now().source.add("Fresh"))).toBeNull();
    expect(useWorkspace.getState().notes).toHaveLength(before);
    expect(links(state.text)).toEqual(["One"]);
  });

  it("takes out the link alone, puts them in another order, and keeps a new property with the view", async () => {
    const { state, now } = pages(makeForm("table", ["One", "Two", "library/one.md", "Three"]));
    act(() => now().source.takeOut(["library/one.md"]));
    expect(links(state.text)).toEqual(["Two", "Three"]);
    act(() => now().source.reorder(["library/three.md", "library/two.md"]));
    expect(links(state.text)).toEqual(["Three", "Two"]);
    await act(async () => void (await now().source.saveProperties([...now().schema.properties, { key: "due", type: "date", options: [] }])));
    expect(readForm(state.text)!.settings).toEqual({ properties: [{ key: "due", type: "date", options: [] }] });
    // What the pages have themselves is not the view's to take away.
    expect(await act(async () => now().source.saveProperties([]))).toBe(false);
    for (const path of ["library/one.md", "library/two.md", "library/three.md"] as const) expect((await vault.read(path)).text).toBe(FILES[path]);
  });
});

describe("a board of pages with no choice", () => {
  const TEXT = makeForm("kanban", ["One", "Three"]);

  it("gives them a Status in one change, and one Undo takes both back", async () => {
    const runBatch = vi.fn(async (changes: unknown[]) => ({ changes: changes.length, results: changes.map(() => ({})), commit: "c0ffee" }));
    const undoCommit = vi.fn(async () => ({ commit: "beef", conflict: null }));
    const { api, state } = block(TEXT);
    useWorkspace.setState({ client: Object.assign(Object.create(vault) as VaultClient, { runBatch, undoCommit }) });
    render(<PagesView api={api} page={page} />);
    fireEvent.click(screen.getByRole("button", { name: "Add a Status to these 2 pages" }));
    await waitFor(() => expect(useWorkspace.getState().toasts.at(-1)?.text).toBe("Added a Status to 2 pages"));
    expect(runBatch).toHaveBeenCalledTimes(1);
    expect(runBatch.mock.calls[0]![0]).toEqual(["library/one.md", "library/three.md"].map((path) => ({ kind: "update_props", path, props: { status: "Todo" } })));
    expect(readForm(state.text)!.settings).toEqual({ properties: [{ key: "status", type: "select", options: ["Todo", "Doing", "Done"] }], group_by: "status" });
    await act(async () => void (await useWorkspace.getState().toasts.at(-1)!.action!.run()));
    expect(undoCommit).toHaveBeenCalledWith("c0ffee");
    expect(state.text).toBe(TEXT);
  });

  it("changes nothing at all when the pages cannot be written", async () => {
    const { api, state } = block(TEXT);
    useWorkspace.setState({ client: Object.assign(Object.create(vault) as VaultClient, { runBatch: async () => Promise.reject(new Error("A page changed since you read it")) }) });
    render(<PagesView api={api} page={page} />);
    fireEvent.click(screen.getByRole("button", { name: "Add a Status to these 2 pages" }));
    await waitFor(() => expect(useWorkspace.getState().toasts.length).toBeGreaterThan(0));
    expect(state.text).toBe(TEXT);
  });
});
