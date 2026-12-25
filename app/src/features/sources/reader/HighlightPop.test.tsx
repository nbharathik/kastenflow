// A highlight's popup: a comment is saved however it is left, its link opens
// the place again, and removing can be undone. The same for a PDF's highlight
// and one on a page kept from the web.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { parseKastenLink } from "../../../lib/kasten-links";
import type { TextHighlight } from "../../../lib/vault/annotation-types";
import type { Highlight } from "../../../lib/vault/types";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { undoLast } from "../../workspace/undo";
import { useSources } from "../store";
import { FIRST, PRIMER, sampleVault } from "../test-kit";
import { HighlightPop } from "./HighlightPop";

const HIGHLIGHT: Highlight = { id: "h-3", page: 12, rects: [], text: "One idea per note.", color: "yellow", comment: null, cardId: null, created: null, card: null };
const PAGE = "inbox/article.md";
const anchor = { left: 0, top: 0, width: 0, height: 0 };
const write = vi.fn(async (_text: string) => {});
const onClose = vi.fn();
const texts = () => useWorkspace.getState().toasts.map((t) => t.text);
const field = () => screen.getByRole("textbox", { name: "Comment" }) as HTMLTextAreaElement;
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  write.mockClear();
  onClose.mockClear();
  useWorkspace.setState({ toasts: [] });
  Object.defineProperty(navigator, "clipboard", { value: { writeText: write }, configurable: true });
});
afterEach(cleanup);

const LEAVE = [
  ["Escape", () => fireEvent.keyDown(field(), { key: "Escape" })],
  ["a press beside it", () => fireEvent.pointerDown(document.body)],
  ["being taken away", () => cleanup()],
  ["the window closing", () => fireEvent(window, new Event("pagehide"))],
] as const;

describe("the popup of a highlight in a PDF", () => {
  it("copies a link to the PDF at the highlight's page, which the link reader gives back", async () => {
    render(<HighlightPop target={{ kind: "pdf", source: "sources/Zettelkasten primer.pdf", highlight: HIGHLIGHT }} anchor={anchor} bounds={document.body} onClose={onClose} />);
    press("Copy link");
    await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    const link = write.mock.calls[0]![0];
    expect(link).toBe("kasten:pdf/sources/Zettelkasten%20primer.pdf?page=12&highlight=h-3");
    expect(parseKastenLink(link)).toEqual({ kind: "pdf", path: "sources/Zettelkasten primer.pdf", page: 12, highlight: "h-3" });
    await waitFor(() => expect(texts()).toContain("Copied the link to this highlight"));
  });

  it("has what can be done with it, each by name", () => {
    render(<HighlightPop target={{ kind: "pdf", source: "sources/a.pdf", highlight: HIGHLIGHT }} anchor={anchor} bounds={document.body} onClose={onClose} />);
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Make card", "Copy text", "Copy link", "Insert in page", "Explain", "Remove"]);
  });

  it.each(LEAVE)("saves the comment on %s", async (_, leave) => {
    const vault = await sampleVault();
    await useSources.getState().load(PRIMER);
    const highlight = useSources.getState().highlights[PRIMER]!.find((h) => h.id === FIRST)!;
    render(<HighlightPop target={{ kind: "pdf", source: PRIMER, highlight }} anchor={anchor} bounds={document.body} onClose={cleanup} />);
    fireEvent.change(field(), { target: { value: "A second thought" } });
    leave();
    await waitFor(async () => expect((await vault.highlights(PRIMER)).find((h) => h.id === FIRST)!.comment).toBe("A second thought"));
  });

  it("chooses a colour with the arrows, saving the one they stop on", async () => {
    const vault = await sampleVault();
    await useSources.getState().load(PRIMER);
    const edit = vi.spyOn(vault, "editHighlight");
    const highlight = useSources.getState().highlights[PRIMER]!.find((h) => h.id === FIRST)!;
    render(<HighlightPop target={{ kind: "pdf", source: PRIMER, highlight }} anchor={anchor} bounds={document.body} onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole("radio", { name: "Yellow" }), { key: "ArrowRight" });
    fireEvent.keyDown(screen.getByRole("radio", { name: "Green" }), { key: "ArrowRight" });
    expect(screen.getByRole("radio", { name: "Blue" }).getAttribute("aria-checked")).toBe("true");
    cleanup();
    await waitFor(async () => expect((await vault.highlights(PRIMER)).find((h) => h.id === FIRST)!.color).toBe("blue"));
    expect(edit).toHaveBeenCalledTimes(1);
  });
});

describe("the popup of a highlight on a page kept from the web", () => {
  let vault: MemoryVault;
  let mark: TextHighlight;
  const now = async () => (await vault.textHighlights(PAGE)).find((h) => h.id === mark.id);
  const open = () => render(<HighlightPop target={{ kind: "page", note: PAGE, highlight: mark }} anchor={anchor} bounds={document.body} onClose={cleanup} />);

  beforeEach(async () => {
    vault = new MemoryVault({ [PAGE]: "---\nid: 01J8Z3K6Q2M4X7V9B1C5D8E0F2\ntitle: Article\nurl: https://example.com/a\n---\nJot it down.\n" });
    mark = await vault.addTextHighlight(PAGE, { anchor: { quote: "Jot it down" }, color: "pink", comment: "first" });
    await useWorkspace.getState().connect({ client: vault });
    useWorkspace.setState({ toasts: [] });
  });

  it.each(LEAVE)("saves the comment on %s", async (_, leave) => {
    open();
    expect(field().value).toBe("first");
    fireEvent.change(field(), { target: { value: "first, and more" } });
    leave();
    await waitFor(async () => expect((await now())!.comment).toBe("first, and more"));
  });

  it("keeps words that could not be saved, says so once, and shows them again", async () => {
    vi.spyOn(vault, "editTextHighlight").mockRejectedValueOnce(new Error("The disk is full"));
    open();
    fireEvent.change(field(), { target: { value: "long thoughts" } });
    fireEvent.keyDown(field(), { key: "Escape" });
    await waitFor(() => expect(useWorkspace.getState().toasts).toHaveLength(1));
    expect(useWorkspace.getState().toasts[0]).toMatchObject({ failed: true, action: { label: "Try again" } });
    open();
    expect(field().value).toBe("long thoughts");
    fireEvent.keyDown(field(), { key: "Escape" });
    await waitFor(async () => expect((await now())!.comment).toBe("long thoughts"));
  });

  it("copies a link that leads back to the highlight", async () => {
    open();
    press("Copy link");
    await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    expect(parseKastenLink(write.mock.calls[0]![0])).toEqual({ kind: "note", id: "01J8Z3K6Q2M4X7V9B1C5D8E0F2", highlight: mark.id });
  });

  it("removes it with an Undo that brings it back with what was typed", async () => {
    // The preview's own put-back is tested with it.
    const back = vi.spyOn(vault, "putBackTextHighlight").mockResolvedValue();
    open();
    fireEvent.change(field(), { target: { value: "typed just now" } });
    press("Remove");
    await waitFor(async () => expect(await now()).toBeUndefined());
    await waitFor(() => expect(texts()).toContain("Removed the highlight"));
    await undoLast();
    expect(back).toHaveBeenCalledWith(PAGE, expect.objectContaining({ id: mark.id, comment: "typed just now" }));
  });
});
