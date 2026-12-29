// The palette shows full-text hits for what is typed now, never the hits of an
// earlier query after the newer search failed, and a chosen row stays chosen.

import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useShell } from "../../../lib/store";
import type { Found, FoundNotes } from "../../../lib/vault/search-types";
import { usePlaceRequests } from "../place-requests";
import { MemoryVault } from "../preview/memory-vault";
import { derive } from "../store-layout";
import { useWorkspace } from "../store";
import { initialLayout } from "../tabs";
import { field, openPalette } from "./palette/test-kit";

const hit = (path: string, snippet: string): Found => ({ path, title: path, icon: null, kind: "page", project: null, snippet, titleMarks: [], snippetMarks: [], heading: null, near: false });
const found = (...hits: Found[]): FoundNotes => ({ hits, meant: null, more: false });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

beforeEach(async () => {
  localStorage.clear();
  const vault = new MemoryVault({ "library/kiln.md": "---\ntitle: Kiln firing\n---\nStoneware.\n" });
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], recent: [], toasts: [] });
});
afterEach(() => {
  cleanup();
  useShell.setState({ paletteOpen: false, paletteQuery: "" });
});

const type = (text: string) => fireEvent.change(field(), { target: { value: text } });
const asked = (query: string) => expect.objectContaining({ query });
const chosen = () => screen.getAllByRole("option").find((o) => o.getAttribute("aria-selected") === "true")!;
const search = (answer: (query: string) => Promise<FoundNotes>) => vi.spyOn(useWorkspace.getState().client!, "findNotes").mockImplementation((r) => answer(r.query));

describe("the palette's text hits", () => {
  it("keeps the last hits on screen while the newer query is searched, then swaps them", async () => {
    const later = deferred<FoundNotes>();
    const find = search((q) => (q === "ab" ? Promise.resolve(found(hit("library/old.md", "snippet of ab"))) : later.promise));
    await openPalette();
    type("ab");
    await screen.findByText("snippet of ab");
    type("abc");
    await waitFor(() => expect(find).toHaveBeenCalledWith(asked("abc")));
    expect(screen.getByText("snippet of ab")).toBeTruthy();
    later.resolve(found(hit("library/new.md", "snippet of abc")));
    await screen.findByText("snippet of abc");
    expect(screen.queryByText("snippet of ab")).toBeNull();
  });

  it("drops the hits of the earlier query when the newer search fails", async () => {
    search((q) => (q === "ab" ? Promise.resolve(found(hit("library/old.md", "snippet of ab"))) : Promise.reject(new Error("no index"))));
    await openPalette();
    type("ab");
    await screen.findByText("snippet of ab");
    type("abc");
    await waitFor(() => expect(screen.queryByText("snippet of ab")).toBeNull());
  });

  it("keeps the chosen row as hits arrive above it", async () => {
    const later = deferred<FoundNotes>();
    search(() => later.promise);
    await openPalette();
    type("kiln");
    fireEvent.keyDown(field(), { key: "ArrowUp" });
    const label = chosen().textContent;
    await act(async () => later.resolve(found(hit("library/new.md", "a late hit"))));
    expect(screen.getByText("a late hit")).toBeTruthy();
    expect(chosen().textContent).toBe(label);
  });

  it("finds the words on whiteboards and goes to the very thing that says them", async () => {
    const client = useWorkspace.getState().client!;
    const board = await client.createBoard("Glazes", null);
    const { made } = await client.boardApply(board, [{ kind: "sticky", text: "Ash **celadon**", x: 0, y: 0 }]);
    await openPalette();
    type("celadon");
    fireEvent.click(await screen.findByText("Whiteboard · Glazes"));
    expect(useWorkspace.getState().place).toEqual({ view: "boards", path: board });
    expect(usePlaceRequests.getState().board).toMatchObject({ path: board, node: made[0] });
  });

  it("lists recent pages under a Recent heading when the box is empty", async () => {
    useWorkspace.setState({ recent: ["library/kiln.md"] });
    await openPalette();
    expect(screen.getByRole("group", { name: "Recent" }).textContent).toContain("Kiln firing");
  });
});
