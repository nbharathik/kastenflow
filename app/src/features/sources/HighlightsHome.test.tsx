import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PageHighlights } from "../../lib/vault/annotation-types";
import { usePeek } from "../peek/store";
import { useFlags } from "../workspace/flags";
import { HIGHLIGHT_DRAG } from "../workspace/drag";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { undoLast } from "../workspace/undo";
import { HighlightsHome } from "./HighlightsHome";
import { useSources } from "./store";
import { FIRST, PRIMER, sampleVault, SECOND, transfer } from "./test-kit";

const SAVED: PageHighlights = {
  path: "inbox/a-long-read.md",
  title: "A long read",
  url: "https://example.org/read",
  highlights: [{ id: "h-1", anchor: { quote: "Words kept from the web" }, color: "blue", comment: null, created: "2099-01-01T00:00:00Z" }],
  problem: null,
};

async function open(pages: PageHighlights[] = []) {
  const vault = await sampleVault(Object.fromEntries(pages.map((p) => [p.path, `---\ntitle: ${p.title}\n---\n\nText\n`])));
  vi.spyOn(useWorkspace.getState().client!, "allTextHighlights").mockResolvedValue(pages);
  useWorkspace.setState({ place: { view: "highlights" } });
  render(<HighlightsHome />);
  const list = await screen.findByRole("grid", { name: "Highlights" });
  return { vault, list, rows: () => [...list.querySelectorAll<HTMLElement>(".kasten-hls-row")] };
}

const quotes = (rows: HTMLElement[]) => rows.map((r) => r.querySelector("q")!.textContent!);
/** Picks an entry of the Filter menu, in the list it opens. */
const filter = (list: string, entry: string) => {
  fireEvent.click(screen.getByRole("button", { name: "Filter" }));
  fireEvent.click(screen.getByRole("menuitem", { name: list }));
  fireEvent.click(screen.getByRole("menuitemcheckbox", { name: new RegExp(`^${entry}`) }));
};
const key = (el: HTMLElement, name: string) => fireEvent.keyDown(el, { key: name });

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  useFlags.setState({ on: [] });
  usePeek.setState({ peek: null });
});
afterEach(cleanup);

describe("the Highlights view", () => {
  it("lists each PDF's highlights in reading order, with their comments", async () => {
    const { rows, list } = await open();
    expect(within(list).getByRole("rowgroup", { name: "A Zettelkasten primer" })).toBeTruthy();
    expect(rows().map((r) => r.textContent)).toEqual([
      expect.stringMatching(/A note should hold one idea.*Page 1.*The rule the rest follows from\./),
      expect.stringMatching(/Structure is the result of the work.*Page 1/),
      expect.stringMatching(/Keep the reference to the source.*Page 2.*Exactly what a highlight card does\./),
    ]);
  });

  it("has the highlights of saved pages in the same list, and opens and filters both", async () => {
    const { rows, list } = await open([SAVED]);
    expect(within(list).getByRole("rowgroup", { name: "A long read" })).toBeTruthy();
    expect(rows()).toHaveLength(4);
    fireEvent.click(within(screen.getByRole("group", { name: "Show" })).getByRole("button", { name: "Newest" }));
    expect(rows()[0]!.textContent).toContain("A long read");
    filter("Kind", "Saved pages");
    await waitFor(() => expect(quotes(rows())).toEqual(["Words kept from the web"]));
    fireEvent.click(rows()[0]!);
    expect(useWorkspace.getState().place).toEqual({ view: "page", path: SAVED.path });
  });

  it("filters by colour and by words, in the text or the comment, and takes filters off again", async () => {
    const { rows } = await open();
    filter("Colour", "Purple");
    await waitFor(() => expect(rows()).toHaveLength(1));
    filter("Colour", "Green");
    await waitFor(() => expect(rows()).toHaveLength(2));
    const chips = within(screen.getByRole("list", { name: "Filters on" }));
    fireEvent.click(chips.getByRole("button", { name: "Remove filter: Purple" }));
    await waitFor(() => expect(rows()).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(screen.queryByRole("list", { name: "Filters on" })).toBeNull();
    const find = screen.getByRole("combobox", { name: "Find in highlights" });
    fireEvent.change(find, { target: { value: "REFERENCE" } });
    await waitFor(() => expect(quotes(rows())).toEqual([expect.stringContaining("Keep the reference")]));
    fireEvent.change(find, { target: { value: "follows from" } });
    await waitFor(() => expect(quotes(rows())).toEqual([expect.stringContaining("one idea")]));
    // Nothing matches: one line, and one button that clears.
    fireEvent.change(find, { target: { value: "no such words" } });
    expect(await screen.findByText("No highlights match")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByRole("grid", { name: "Highlights" })).toBeTruthy();
  });

  it("makes a highlight's card, which it then opens, and filters by the card's tags", async () => {
    const { vault, rows } = await open();
    await act(async () => fireEvent.click(within(rows()[0]!).getByRole("button", { name: "Make card", hidden: true })));
    const card = useSources.getState().highlights[PRIMER]!.find((h) => h.id === FIRST)!.card!;
    expect(card).toMatch(/^inbox\/.+\.md$/);
    expect(within(rows()[0]!).queryByRole("button", { name: "Make card", hidden: true })).toBeNull();
    await act(async () => useWorkspace.getState().noteChanged((await vault.setTags(card, ["method"], [])).meta));
    fireEvent.click(within(rows()[0]!).getByRole("button", { name: "Card" }));
    expect(useWorkspace.getState().place).toEqual({ view: "page", path: card });
    filter("Tag", "#method");
    await waitFor(() => expect(rows()).toHaveLength(1));
  });

  it("is worked with the keys: move, open at the spot, look beside, pick, remove and undo", async () => {
    const { rows, list } = await open();
    list.focus();
    // The arrows pass by the header of a group that is open.
    key(list, "ArrowDown");
    key(list, "ArrowDown");
    key(list, " ");
    expect(usePeek.getState().peek).toEqual({ path: PRIMER, mode: "side" });
    fireEvent.keyUp(list, { key: " " });
    act(() => usePeek.getState().close());
    key(list, "x");
    expect(within(screen.getByRole("toolbar", { name: "Picked highlights" })).getByText("1 picked")).toBeTruthy();
    const back = vi.spyOn(useWorkspace.getState().client!, "putBackHighlights").mockResolvedValue();
    await act(async () => void key(list, "Delete"));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(screen.queryByRole("toolbar", { name: "Picked highlights" })).toBeNull();
    await act(() => undoLast());
    expect(back).toHaveBeenCalledWith(PRIMER, [expect.objectContaining({ id: SECOND })]);
    key(list, "Enter");
    expect(useWorkspace.getState().place).toEqual({ view: "highlights", path: PRIMER });
  });

  it("drags a highlight, to become its card on a board and a quotation in a page", async () => {
    const { rows } = await open();
    const data = transfer();
    fireEvent.dragStart(rows()[1]!, { dataTransfer: data });
    expect(JSON.parse(data.getData(HIGHLIGHT_DRAG))).toEqual([{ source: PRIMER, id: SECOND }]);
    expect(data.getData("text/plain")).toMatch(/\nA Zettelkasten primer, p\. 1$/);
    expect(data.getData("text/plain")).not.toContain(SECOND);
    expect(data.getData("text/html")).toContain(`&highlight=${SECOND}`.replace("&", "&#38;"));
  });

  it("folds a PDF's highlights away, and keeps them folded the next time", async () => {
    const { list, rows } = await open();
    fireEvent.click(within(list).getByRole("button", { name: /^A Zettelkasten primer/, expanded: true }));
    expect(rows()).toHaveLength(0);
    expect(JSON.parse(localStorage.getItem("kasten.flags")!)).toEqual([`fold:highlights:${PRIMER}`]);
    cleanup();
    render(<HighlightsHome />);
    const again = await screen.findByRole("grid", { name: "Highlights" });
    expect(again.querySelectorAll(".kasten-hls-row")).toHaveLength(0);
  });

  it("copies the words of all that are picked, with where they are from", async () => {
    const { list } = await open();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    list.focus();
    fireEvent.keyDown(list, { key: "a", ctrlKey: true });
    fireEvent.click(within(screen.getByRole("toolbar", { name: "Picked highlights" })).getByRole("button", { name: /Copy text/ }));
    expect(writeText.mock.calls[0]![0]).toMatch(/^> A note should hold one idea[^]*— A Zettelkasten primer, page 2/);
    Reflect.deleteProperty(navigator, "clipboard");
  });
});

describe("the shelf", () => {
  it("shows each PDF with how much is highlighted, and opens it", async () => {
    await open();
    const shelf = screen.getByRole("grid", { name: "PDFs" });
    expect(shelf.textContent).toContain("3 highlights");
    fireEvent.click(within(shelf).getByText("A Zettelkasten primer"));
    expect(useWorkspace.getState().place).toEqual({ view: "highlights", path: PRIMER });
  });

  it("has a menu on each, by its button, a right click or the keys", async () => {
    await open();
    const shelf = screen.getByRole("grid", { name: "PDFs" });
    fireEvent.click(within(shelf).getByRole("button", { name: "More for A Zettelkasten primer" }));
    const names = screen.getAllByRole("menuitem").map((el) => el.textContent);
    for (const name of ["Rename…", "Gather on a notes page", "Copy link", "Move to trash"]) expect(names.some((n) => n!.startsWith(name))).toBe(true);
    key(screen.getByRole("menu"), "Escape");
    shelf.focus();
    key(shelf, "ArrowRight");
    const trash = vi.spyOn(useWorkspace.getState().client!, "trashSource").mockResolvedValue("trash/x.pdf");
    await act(async () => void key(shelf, "Delete"));
    await waitFor(() => expect(trash).toHaveBeenCalledWith(PRIMER));
  });

  it("steps a PDF back whose highlights the filters all hide", async () => {
    await open();
    const book = () => screen.getByRole("grid", { name: "PDFs" }).querySelector("[data-row]")!;
    expect(book().classList.contains("is-quiet")).toBe(false);
    fireEvent.change(screen.getByRole("combobox", { name: "Find in highlights" }), { target: { value: "no such words" } });
    await waitFor(() => expect(book().classList.contains("is-quiet")).toBe(true));
  });
});

describe("when there is nothing to list", () => {
  it("invites a first PDF when there are none, with one button and no filters", async () => {
    useSources.setState({ list: null, highlights: {}, problems: {}, pages: null });
    await useWorkspace.getState().connect({ client: new MemoryVault({}) });
    render(<HighlightsHome />);
    expect(await screen.findByText("Drop a PDF here to read and highlight it")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Import PDF…" })).toHaveLength(1);
    expect(screen.queryByRole("toolbar", { name: "Filters" })).toBeNull();
  });

  it("says which highlights cannot be read, and never that there are none", async () => {
    await sampleVault();
    const client = useWorkspace.getState().client!;
    const [one] = await client.allHighlights();
    vi.spyOn(client, "allHighlights").mockResolvedValue([{ source: { ...one!.source, highlights: 0, problem: "line 3 is broken" }, highlights: [] }]);
    vi.spyOn(client, "allTextHighlights").mockResolvedValue([]);
    render(<HighlightsHome />);
    expect(await screen.findByText(/The highlights of “A Zettelkasten primer” cannot be read/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Show file" })).toBeTruthy();
    expect(screen.queryByText("Nothing highlighted yet")).toBeNull();
  });
});
