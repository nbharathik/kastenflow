import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useShell } from "../../../lib/store";
import { useChat } from "../../chat/store";
import { resetChat, scriptedChat } from "../../chat/test-kit";
import { useWorkspace } from "../../workspace/store";
import { sourceFilesChanged } from "../events";
import { showSpot } from "../highlight-request";
import { useSources } from "../store";
import { FIRST, PRIMER, SECOND, sampleVault, THIRD } from "../test-kit";
import PdfReader from "./PdfReader";

// pdf.js stands in: A4 pages, two of them unless a test says more, whose text layer is one line each.
const pdf = vi.hoisted(() => {
  const SIZE = { width: 595, height: 842 };
  const WORDS: Record<number, string> = { 1: "A note should hold one idea.", 2: "Read old notes often." };
  class TextLayer {
    constructor(private readonly options: { textContentSource: number; container: HTMLElement }) {}
    render() {
      const span = document.createElement("span");
      span.textContent = WORDS[this.options.textContentSource] ?? "";
      this.options.container.append(span);
      return Promise.resolve();
    }
    cancel() {}
  }
  const size = { pages: 2 };
  const cleanups: number[] = [];
  const destroy = vi.fn(async () => {});
  const outline = [{ title: "Reading", dest: [{ num: 7 }], items: [{ title: "Often", dest: "often", items: [] }] }];
  const links: unknown[] = [{ subtype: "Link", rect: [72, 500, 200, 512], dest: "often" }];
  const openPdf = vi.fn(async (_bytes: Uint8Array, _options?: { ask?(wrong: boolean): Promise<string> }) => {
    // As in pdf.js, nothing can be drawn or read from a document once it was closed.
    let closed = false;
    const open = <T,>(value: T): T => {
      if (closed) throw new Error("Transport destroyed");
      return value;
    };
    const page = (n: number) => ({
      getViewport: ({ scale }: { scale: number }) => ({ width: SIZE.width * scale, height: SIZE.height * scale, transform: [scale, 0, 0, -scale, 0, SIZE.height * scale] }),
      render: () => open({ promise: Promise.resolve(), cancel() {} }),
      streamTextContent: () => open(n),
      getAnnotations: async () => (n === 1 ? links : []),
      getTextContent: async () => open({ items: [{ str: WORDS[n] ?? "", transform: [12, 0, 0, 12, 72, 730], width: 228, height: 12, hasEOL: false }] }),
      cleanup: () => void cleanups.push(n),
    });
    return {
      numPages: size.pages,
      getPage: async (n: number) => open(page(n)),
      getOutline: async () => outline,
      getDestination: async (_name: string) => [1],
      getPageIndex: async () => 1,
      loadingTask: {
        destroy: () => {
          closed = true;
          return destroy();
        },
      },
    };
  });
  return { SIZE, size, destroy, openPdf, cleanups, lib: { TextLayer } };
});
vi.mock("../pdf/load", () => ({ openPdf: pdf.openPdf, pdfjs: async () => pdf.lib }));

/** Page n's top in the window: pages sit one under another, 18 px apart. */
const pageTop = (n: number) => (n - 1) * (pdf.SIZE.height + 18);
/** The pages' scroll area: a page and its margins wide. */
const VIEW = { width: pdf.SIZE.width + 56, height: 1400 };

beforeEach(() => {
  localStorage.clear();
  pdf.destroy.mockClear();
  pdf.cleanups.length = 0;
  pdf.size.pages = 2;
  vi.stubGlobal("innerHeight", VIEW.height);
  // A pane that fits a page at its own size.
  vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) {
    return this.classList.contains("kasten-reader-pages") ? VIEW.width : 0;
  });
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) {
    return this.classList.contains("kasten-reader-pages") ? VIEW.height : 0;
  });
  // jsdom lays nothing out: pages get their places, the rest is at 0.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const n = Number((this as HTMLElement).dataset?.page);
    if (this.classList.contains("kasten-reader-pages")) return { x: 0, y: 0, left: 0, top: 0, right: VIEW.width, bottom: VIEW.height, ...VIEW, toJSON: () => ({}) } as DOMRect;
    const [top, width, height] = this.classList.contains("kasten-pdf-page") ? [pageTop(n), pdf.SIZE.width, pdf.SIZE.height] : [0, 0, 0];
    return { x: 0, y: top, left: 0, top, right: width, bottom: top + height, width, height, toJSON: () => ({}) } as DOMRect;
  });
  Element.prototype.scrollTo = vi.fn();
});
afterEach(() => {
  cleanup();
  window.getSelection()?.removeAllRanges();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Selects `range`, as a pointer does: in place of what was selected. */
function pick(range: Range) {
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
}

async function open() {
  const vault = await sampleVault();
  const view = render(<PdfReader path={PRIMER} />);
  const page = (n: number) => screen.getByRole("region", { name: `Page ${n}` });
  await screen.findByRole("region", { name: "Page 2" });
  // Drawn: the text layers are there.
  await within(page(2)).findByText("Read old notes often.");
  const marks = (id?: string) => [...document.querySelectorAll<HTMLElement>(`.kasten-pdf-mark${id ? `[data-highlight="${id}"]` : ""}`)];
  await vi.waitFor(() => expect(marks()).toHaveLength(6));
  return { vault, view, page, marks };
}

describe("the PDF reader", () => {
  it("draws each page with its highlights where they are", async () => {
    const { page, marks } = await open();
    expect(screen.getByText("Page 1 of 2")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "A Zettelkasten primer" })).toBeTruthy();
    expect(page(1).querySelectorAll(".kasten-pdf-mark")).toHaveLength(4);
    expect(page(2).querySelectorAll(".kasten-pdf-mark")).toHaveLength(2);
    // The pane is as wide as the page and its margins, so the scale is 1:
    // points are pixels, measured from the top.
    const first = marks(FIRST)[0]!;
    expect(first.className).toContain("is-yellow");
    expect(parseFloat(first.style.left)).toBe(72);
    expect(parseFloat(first.style.top)).toBeCloseTo(842 - 608.2);
    expect(parseFloat(first.style.width)).toBeCloseTo(499.01 - 72);
    const list = screen.getByRole("complementary", { name: "Highlights in this PDF" });
    expect(within(list).getAllByRole("row").map((b) => b.textContent)).toEqual([
      expect.stringContaining("A note should hold one idea"),
      expect.stringContaining("Structure is the result"),
      expect.stringContaining("Keep the reference"),
    ]);
  });

  it("highlights a selection in the colour picked", async () => {
    const { vault, page } = await open();
    const words = within(page(2)).getByText("Read old notes often.");
    const range = document.createRange();
    range.selectNodeContents(words);
    pick(range);
    // The line, 100 px down page 2, as the window has it.
    const line = { left: 72, top: pageTop(2) + 100, right: 300, bottom: pageTop(2) + 112, width: 228, height: 12 };
    vi.spyOn(Range.prototype, "getClientRects").mockReturnValue([line] as unknown as DOMRectList);
    fireEvent.pointerUp(words, { button: 0, clientX: 200, clientY: line.top + 5 });
    const bar = await screen.findByRole("toolbar", { name: "Highlight the selection" });
    await act(async () => fireEvent.click(within(bar).getByRole("button", { name: "Highlight blue" })));
    const made = { page: 2, rects: [[72, 730, 300, 742]], text: "Read old notes often.", color: "blue" };
    expect((await vault.highlights(PRIMER)).at(-1)).toMatchObject(made);
    expect(useSources.getState().highlights[PRIMER]!.at(-1)).toMatchObject(made);
    expect(screen.queryByRole("toolbar", { name: "Highlight the selection" })).toBeNull();
    expect(window.getSelection()!.isCollapsed).toBe(true);
    // The colour is kept for next time.
    expect(localStorage.getItem("kasten.highlight.color")).toBe("blue");
  });

  it("opens a highlight clicked, whose card then opens beside the reader", async () => {
    const { page } = await open();
    // Inside the first line of the first highlight: x 72 to 499, y 234 to 246.
    fireEvent.pointerUp(page(1), { button: 0, clientX: 100, clientY: 240 });
    const pop = await screen.findByRole("dialog", { name: "Highlight" });
    expect(within(pop).getByRole("radio", { name: "Yellow" }).getAttribute("aria-checked")).toBe("true");
    expect((within(pop).getByRole("textbox", { name: "Comment" }) as HTMLTextAreaElement).value).toBe("The rule the rest follows from.");
    await act(async () => fireEvent.click(within(pop).getByRole("button", { name: "Make card" })));
    const card = useSources.getState().highlights[PRIMER]!.find((h) => h.id === FIRST)!.card!;
    expect(useWorkspace.getState().stack).toEqual([card]);
    expect(screen.queryByRole("dialog", { name: "Highlight" })).toBeNull();
    // A click where no highlight is opens nothing.
    fireEvent.pointerUp(page(1), { button: 0, clientX: 30, clientY: 30 });
    await new Promise((r) => setTimeout(r, 5));
    expect(screen.queryByRole("dialog", { name: "Highlight" })).toBeNull();
  });

  it("recolours and removes a highlight from its popover", async () => {
    const { vault, page, marks } = await open();
    fireEvent.pointerUp(page(1), { button: 0, clientX: 100, clientY: 240 });
    const pop = await screen.findByRole("dialog", { name: "Highlight" });
    await act(async () => fireEvent.click(within(pop).getByRole("radio", { name: "Green" })));
    expect(marks(FIRST)[0]!.className).toContain("is-green");
    await act(async () => fireEvent.click(within(pop).getByRole("button", { name: "Remove" })));
    expect(marks(FIRST)).toHaveLength(0);
    expect((await vault.highlights(PRIMER)).map((h) => h.id)).not.toContain(FIRST);
  });

  it("asks AI about the pages in view from the bar, in a chat that holds just those pages", async () => {
    resetChat(scriptedChat());
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Ask AI about these pages…" }));
    const form = screen.getByRole("dialog", { name: "Ask AI about these pages" });
    expect((within(form).getByRole("textbox", { name: "Pages" }) as HTMLInputElement).value).toBe("1");
    fireEvent.change(within(form).getByRole("textbox", { name: "Pages" }), { target: { value: "1-2" } });
    act(() => fireEvent.click(within(form).getByRole("button", { name: "Ask in chat" })));
    const thread = useChat.getState().threads[useChat.getState().active!]!;
    expect(thread.context).toEqual([
      { kind: "pdf", label: "A Zettelkasten primer · pp. 1-2 + 3 highlights", ref: [PRIMER, "pages:1-2", `highlights:${FIRST},${SECOND},${THIRD}`], origin: "added" },
    ]);
    expect(useShell.getState().chatOpen).toBe(true);
  });

  it("explains a highlight in the chat from its popover", async () => {
    const chat = scriptedChat();
    resetChat(chat);
    const { page } = await open();
    fireEvent.pointerUp(page(1), { button: 0, clientX: 100, clientY: 240 });
    const pop = await screen.findByRole("dialog", { name: "Highlight" });
    await act(async () => fireEvent.click(within(pop).getByRole("button", { name: "Explain" })));
    expect(screen.queryByRole("dialog", { name: "Highlight" })).toBeNull();
    await vi.waitFor(() => expect(chat.requests).toHaveLength(1));
    // The Explain action, about that highlight on its page.
    expect(chat.requests[0]).toMatchObject({
      text: expect.stringContaining("Explain the selected text in plain language"),
      context: [{ kind: "pdf", label: "A Zettelkasten primer · p. 1 + 1 highlight", ref: [PRIMER, "pages:1", `highlights:${FIRST}`] }],
    });
  });

  it("scrolls to a spot asked for and flashes its highlight", async () => {
    const { marks } = await open();
    act(() => showSpot({ source: PRIMER, page: 2, highlight: THIRD }));
    const flashing = () => marks().filter((m) => m.classList.contains("is-flashing"));
    expect(flashing()).toEqual(marks(THIRD));
    expect(flashing()).toHaveLength(2);
    const scroller = document.querySelector(".kasten-reader-pages")!;
    // Page 2's top, then the highlight's top on it, a third down the view.
    expect(vi.mocked(scroller.scrollTo)).toHaveBeenLastCalledWith({ top: expect.closeTo(pageTop(2) + (842 - 736.2) - 0.3 * VIEW.height, 3) });
    // The side list does the same.
    const list = screen.getByRole("complementary", { name: "Highlights in this PDF" });
    fireEvent.click(within(list).getByRole("row", { name: /A note should hold one idea/ }));
    expect(flashing()).toEqual(marks(FIRST));
    expect(vi.mocked(scroller.scrollTo)).toHaveBeenLastCalledWith({ top: 0 });
  });

  it("takes a spot asked for before it opened", async () => {
    await sampleVault();
    showSpot({ source: PRIMER, highlight: THIRD });
    render(<PdfReader path={PRIMER} />);
    await vi.waitFor(() => expect(document.querySelectorAll(`.kasten-pdf-mark.is-flashing[data-highlight="${THIRD}"]`)).toHaveLength(2));
  });

  it("draws only the pages near the view, and lets go of one gone far from it", async () => {
    pdf.size.pages = 60;
    await sampleVault();
    render(<PdfReader path={PRIMER} />);
    const drawn = () => [...document.querySelectorAll<HTMLElement>(".kasten-pdf-page")].map((el) => Number(el.dataset.page));
    await screen.findByRole("region", { name: "Page 1" });
    await within(screen.getByRole("region", { name: "Page 1" })).findByText("A note should hold one idea.");
    expect(drawn().length).toBeLessThan(8);
    expect(pdf.cleanups).toEqual([]);
    const scroller = document.querySelector(".kasten-reader-pages")!;
    scroller.scrollTop = pageTop(40);
    fireEvent.scroll(scroller);
    expect(screen.getByText("Page 40 of 60")).toBeTruthy();
    expect(drawn()).toContain(40);
    expect(drawn()).not.toContain(1);
    await vi.waitFor(() => expect(pdf.cleanups).toContain(1));
  });

  it("takes a colour's key only when it is not typed into a field", async () => {
    const { vault, page } = await open();
    const before = (await vault.highlights(PRIMER)).length;
    const words = within(page(2)).getByText("Read old notes often.");
    const range = document.createRange();
    range.selectNodeContents(words);
    pick(range);
    const line = { left: 72, top: pageTop(2) + 100, right: 300, bottom: pageTop(2) + 112, width: 228, height: 12 };
    vi.spyOn(Range.prototype, "getClientRects").mockReturnValue([line] as unknown as DOMRectList);
    fireEvent.pointerUp(words, { button: 0, clientX: 200, clientY: line.top + 5 });
    await screen.findByRole("toolbar", { name: "Highlight the selection" });
    // A field elsewhere, such as another pane's title, gets its digit.
    const field = document.createElement("input");
    document.body.append(field);
    await act(async () => fireEvent.keyDown(field, { key: "2" }));
    expect((await vault.highlights(PRIMER)).length).toBe(before);
    field.remove();
    await act(async () => fireEvent.keyDown(window, { key: "2" }));
    await vi.waitFor(async () => expect((await vault.highlights(PRIMER)).length).toBe(before + 1));
  });

  it("names the page read while a selection's bar is open", async () => {
    const { page } = await open();
    const words = within(page(2)).getByText("Read old notes often.");
    const range = document.createRange();
    range.selectNodeContents(words);
    pick(range);
    const line = { left: 72, top: pageTop(2) + 100, right: 300, bottom: pageTop(2) + 112, width: 228, height: 12 };
    vi.spyOn(Range.prototype, "getClientRects").mockReturnValue([line] as unknown as DOMRectList);
    fireEvent.pointerUp(words, { button: 0, clientX: 200, clientY: line.top + 5 });
    await screen.findByRole("toolbar", { name: "Highlight the selection" });
    fireEvent.scroll(document.querySelector(".kasten-reader-pages")!);
    expect(screen.getByText(/^Page \d of 2$/)).toBeTruthy();
    expect(screen.queryByText(/NaN/)).toBeNull();
  });

  it("stays open while its tab is hidden, at its place in what was found", async () => {
    const vault = await sampleVault();
    const reads = vi.spyOn(vault, "readSource");
    const tab = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <PdfReader path={PRIMER} />
      </Activity>
    );
    const view = render(tab("visible"));
    const words = () => within(screen.getByRole("region", { name: "Page 1" })).findByText("A note should hold one idea.");
    await screen.findByRole("region", { name: "Page 1" });
    await words();
    fireEvent.keyDown(screen.getByRole("region", { name: "Page 1" }), { key: "f", ctrlKey: true });
    fireEvent.change(screen.getByRole("textbox", { name: "Find in this PDF" }), { target: { value: "note" } });
    const find = () => screen.getByRole("search", { name: "Find in this PDF" }).textContent;
    await vi.waitFor(() => expect(find()).toContain("1 of 2 · page 1"));
    fireEvent.click(screen.getByRole("button", { name: "Next match" }));
    expect(find()).toContain("2 of 2 · page 2");
    // It goes to the match once the page's boxes are read.
    const went = vi.mocked(document.querySelector(".kasten-reader-pages")!.scrollTo);
    await vi.waitFor(() => expect(went).toHaveBeenLastCalledWith({ top: expect.closeTo(pageTop(2) + 100 - 0.3 * VIEW.height, -1) }));
    went.mockClear();

    view.rerender(tab("hidden"));
    expect(pdf.destroy).not.toHaveBeenCalled();
    // A highlight made elsewhere meanwhile is there on coming back.
    await vault.addHighlight(PRIMER, { page: 1, rects: [[72, 700, 200, 712]], text: "note", color: "green", comment: null });
    view.rerender(tab("visible"));
    // The pages are drawn again, from the document that is open.
    await words();
    await vi.waitFor(() => expect(document.querySelectorAll(".kasten-pdf-mark")).toHaveLength(7));
    // Longer than the pause before what is typed is looked for.
    await new Promise((r) => setTimeout(r, 200));
    expect(find()).toContain("2 of 2 · page 2");
    expect(document.querySelector(".kasten-reader-pages")!.scrollTo).not.toHaveBeenCalled();
    expect(reads).toHaveBeenCalledOnce();
    view.unmount();
    expect(pdf.destroy).toHaveBeenCalledOnce();
  });

  it("says when a PDF can't be opened, and lets go of one it opened", async () => {
    await sampleVault();
    pdf.openPdf.mockRejectedValueOnce(new Error("Invalid PDF structure."));
    const broken = render(<PdfReader path={PRIMER} />);
    expect((await screen.findByRole("alert")).textContent).toBe("This PDF could not be opened: Invalid PDF structure.");
    broken.unmount();
    const { view } = await open();
    expect(pdf.destroy).not.toHaveBeenCalled();
    view.unmount();
    expect(pdf.destroy).toHaveBeenCalledOnce();
  });
});

describe("finding the way in a PDF", () => {
  const scrolled = () => vi.mocked(document.querySelector<HTMLElement>(".kasten-reader-pages")!.scrollTo);

  it("goes to a page number typed into the bar", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Page 1 of 2" }));
    const field = screen.getByRole("textbox", { name: "Go to page" });
    fireEvent.change(field, { target: { value: "2" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(scrolled()).toHaveBeenLastCalledWith({ top: pageTop(2) - 12 });
  });

  it("goes to a chapter of the PDF's outline", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: /^Contents/ }));
    const chapters = await screen.findByRole("grid", { name: "Chapters" });
    expect(within(chapters).getAllByRole("row").map((row) => row.textContent)).toEqual(["Reading2", "Often2"]);
    fireEvent.click(within(chapters).getByRole("row", { name: /Reading/ }));
    expect(scrolled()).toHaveBeenLastCalledWith({ top: pageTop(2) - 12 });
  });

  it("shows the pages of a short PDF small, and goes to the one that is pressed", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: /^Contents/ }));
    const contents = screen.getByRole("navigation", { name: "Contents of this PDF" });
    fireEvent.click(await within(contents).findByText("Pages"));
    const pages = await within(contents).findAllByRole("option");
    expect(pages.map((page) => page.getAttribute("aria-label")!.slice(0, 6))).toEqual(["Page 1", "Page 2"]);
    fireEvent.click(pages[1]!);
    expect(scrolled()).toHaveBeenLastCalledWith({ top: pageTop(2) - 12 });
  });

  it("opens again on the page it was left on", async () => {
    localStorage.setItem("kasten.readerPages", JSON.stringify({ [PRIMER]: 2 }));
    await open();
    expect(scrolled()).toHaveBeenCalledWith({ top: pageTop(2) - 12 });
  });

  it("finds text across the pages with Mod+F", async () => {
    await open();
    fireEvent.keyDown(screen.getByRole("region", { name: "Page 1" }), { key: "f", ctrlKey: true });
    const find = screen.getByRole("textbox", { name: "Find in this PDF" });
    fireEvent.change(find, { target: { value: "old notes" } });
    await vi.waitFor(() => expect(screen.getByRole("search", { name: "Find in this PDF" }).textContent).toContain("1 of 1 · page 2"));
    // The match itself, not only its page.
    await vi.waitFor(() => expect(scrolled()).toHaveBeenLastCalledWith({ top: expect.closeTo(pageTop(2) + 100 - 0.3 * VIEW.height, -1) }));
    fireEvent.change(find, { target: { value: "zebra" } });
    await vi.waitFor(() => expect(screen.getByRole("search", { name: "Find in this PDF" }).textContent).toContain("No results"));
    fireEvent.keyDown(find, { key: "Escape" });
    expect(screen.queryByRole("search", { name: "Find in this PDF" })).toBeNull();
  });

  it("goes back to the point left after a link", async () => {
    const { page } = await open();
    const scroller = document.querySelector(".kasten-reader-pages")!;
    scroller.scrollTop = 300;
    fireEvent.scroll(scroller);
    fireEvent.click(await within(page(1)).findByRole("button", { name: "Go to this place in the PDF" }));
    await vi.waitFor(() => expect(scrolled()).toHaveBeenLastCalledWith({ top: pageTop(2) - 12 }));
    expect(screen.getByRole("button", { name: "Back to page 1" })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "ArrowLeft", altKey: true });
    expect(scrolled()).toHaveBeenLastCalledWith({ top: expect.closeTo(300, 5) });
    expect(screen.queryByRole("button", { name: "Back to page 1" })).toBeNull();
  });

  it("keeps the point being read in its place through a zoom", async () => {
    await open();
    const scroller = document.querySelector(".kasten-reader-pages")!;
    scroller.scrollTop = pageTop(2) + 200;
    fireEvent.scroll(scroller);
    fireEvent.keyDown(document.body, { key: "+", ctrlKey: true });
    // The next step up from 100 % is 110 %; the gap between pages does not grow.
    expect(screen.getByRole("button", { name: "Zoom, 110%" })).toBeTruthy();
    expect(scroller.scrollTop).toBeCloseTo((842 + 200) * 1.1 + 18);
    fireEvent.keyDown(document.body, { key: "0" });
    expect(scroller.scrollTop).toBeCloseTo(pageTop(2) + 200);
  });

  it("walks through the highlights by keys and opens one", async () => {
    await open();
    fireEvent.keyDown(document.body, { key: "n" });
    fireEvent.keyDown(document.body, { key: "n" });
    expect([...document.querySelectorAll<HTMLElement>(".kasten-pdf-mark.is-current")].map((m) => m.dataset.highlight)).toContain(SECOND);
    fireEvent.keyDown(document.body, { key: "Enter" });
    expect(await screen.findByRole("dialog", { name: "Highlight" })).toBeTruthy();
  });

  it("marks a selection over two pages as one highlight", async () => {
    const { page, vault } = await open();
    const from = within(page(1)).getByText("A note should hold one idea.").firstChild!;
    const to = within(page(2)).getByText("Read old notes often.").firstChild!;
    const range = document.createRange();
    range.setStart(from, 14);
    range.setEnd(to, 14);
    pick(range);
    vi.spyOn(Range.prototype, "getClientRects").mockImplementation(function (this: Range) {
      const top = pageTop(this.startContainer === from ? 1 : 2) + 100;
      return [{ left: 72, top, right: 300, bottom: top + 12, width: 228, height: 12 }] as unknown as DOMRectList;
    });
    fireEvent.pointerUp(page(2), { button: 0, clientX: 200, clientY: pageTop(2) + 105 });
    await screen.findByRole("toolbar", { name: "Highlight the selection" });
    await act(async () => fireEvent.keyDown(window, { key: "3" }));
    await vi.waitFor(async () => expect((await vault.highlights(PRIMER)).slice(-2).map((h) => [h.page, h.text])).toEqual([[1, "hold one idea."], [2, "Read old notes"]]));
    const [first, second] = (await vault.highlights(PRIMER)).slice(-2);
    expect(second!.group).toBe(first!.id);
  });

  it("asks for a PDF's password, and again when it is wrong", async () => {
    await sampleVault();
    const real = pdf.openPdf.getMockImplementation()!;
    pdf.openPdf.mockImplementationOnce(async (bytes, options) => {
      let wrong = false;
      while ((await options!.ask!(wrong)) !== "open") wrong = true;
      return real(bytes);
    });
    render(<PdfReader path={PRIMER} />);
    fireEvent.change(await screen.findByLabelText("This PDF has a password"), { target: { value: "shut" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect((await screen.findByRole("alert")).textContent).toContain("not the password");
    fireEvent.change(screen.getByLabelText("This PDF has a password"), { target: { value: "open" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(await screen.findByRole("region", { name: "Page 2" })).toBeTruthy();
  });

  it("opens a PDF whose highlights cannot be read, and says so", async () => {
    const vault = await sampleVault();
    vi.spyOn(vault, "highlights").mockRejectedValue(new Error("line 3 is not JSON"));
    render(<PdfReader path={PRIMER} />);
    expect(await screen.findByRole("region", { name: "Page 1" })).toBeTruthy();
    expect((await screen.findByText(/highlights of this PDF cannot be read/)).textContent).toContain("line 3 is not JSON");
  });

  it("reads a PDF again whose file changed on disk, in one go, and keeps what cannot be opened as it was", async () => {
    const { vault, page } = await open();
    const toast = vi.spyOn(useWorkspace.getState(), "toast");
    const opened = pdf.openPdf.mock.calls.length;
    // Told of, but the same file.
    act(() => sourceFilesChanged([PRIMER]));
    await new Promise((done) => setTimeout(done, 50));
    expect(pdf.openPdf.mock.calls.length).toBe(opened);
    const read = vi.spyOn(vault, "readSource").mockResolvedValue(new Uint8Array([1, 2, 3]));
    pdf.openPdf.mockRejectedValueOnce(new Error("half of it")).mockRejectedValueOnce(new Error("half of it"));
    act(() => sourceFilesChanged([PRIMER]));
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringContaining("half of it"), "failed"), 4000);
    expect(page(1)).toBeTruthy();
    expect(pdf.destroy).not.toHaveBeenCalled();
    read.mockResolvedValue(new Uint8Array([4, 5, 6]));
    pdf.size.pages = 3;
    act(() => sourceFilesChanged([PRIMER]));
    await screen.findByText("Page 1 of 3");
    await vi.waitFor(() => expect(pdf.destroy).toHaveBeenCalledOnce());
    await within(page(2)).findByText("Read old notes often.");
  });
});
