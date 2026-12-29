import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PdfFind, type FindShown } from "./PdfFind";

const LINES = [["a note"], ["nothing"], ["a note, a note"], ["another note"]];

function open(current: number, pages: readonly string[][] = LINES) {
  const doc = {
    numPages: pages.length,
    getPage: async (n: number) => ({
      getTextContent: async () => ({ items: pages[n - 1]!.map((str, i) => ({ str, dir: "ltr", width: str.length * 5, height: 10, transform: [10, 0, 0, 10, 72, 700 - 14 * i], fontName: "f", hasEOL: true })), styles: {} }),
    }),
  } as never;
  const onGo = vi.fn();
  const onClose = vi.fn();
  const shown: { now: FindShown | null } = { now: null };
  const onMatches = (s: FindShown | null) => void (shown.now = s);
  render(
    <div className="kasten-reader">
      <button type="button">Page</button>
      <PdfFind doc={doc} current={current} onMatches={onMatches} onGo={onGo} onClose={onClose} />
    </div>,
  );
  const field = screen.getByRole("textbox", { name: "Find in this PDF" });
  const type = (words: string) => fireEvent.change(field, { target: { value: words } });
  return { onGo, onClose, shown, field, type };
}
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("finding in a PDF", () => {
  it("begins at the page in view and goes from match to match, round to the start", async () => {
    const { onGo, field, type, shown } = open(3);
    type("NOTE");
    await screen.findByText("2 of 4 · page 3");
    await vi.waitFor(() => expect(onGo).toHaveBeenLastCalledWith(3, [81.55, 697.8, 103.82, 707.8]));
    expect(shown.now!.at).toEqual({ page: 3, index: 0 });
    fireEvent.keyDown(field, { key: "Enter" });
    await screen.findByText("3 of 4 · page 3");
    fireEvent.keyDown(screen.getByRole("button", { name: "Page" }), { key: "F3" });
    await screen.findByText("4 of 4 · page 4");
    fireEvent.click(screen.getByRole("button", { name: "Next match" }));
    await screen.findByText("1 of 4 · page 1");
    fireEvent.keyDown(field, { key: "Enter", shiftKey: true });
    await screen.findByText("4 of 4 · page 4");
    // The boxes of a page that was not gone to come when they are asked for.
    act(() => void shown.now!.boxes(3));
    await vi.waitFor(() => expect(shown.now!.boxes(3)).toHaveLength(2));
  });

  it("says when there is nothing, and when there is no text", async () => {
    const { type } = open(1);
    type("zebra");
    await screen.findByText("No results");
    cleanup();
    open(1, [[], []]).type("note");
    await screen.findByText("This PDF has no text to search");
  });

  it("matches case and whole words by button and key, and keeps the choice", async () => {
    const { type, field } = open(1);
    type("note");
    await screen.findByText("1 of 4 · page 1");
    fireEvent.keyDown(field, { key: "c", code: "KeyC", altKey: true });
    expect(screen.getByRole("button", { name: "Match case" }).getAttribute("aria-pressed")).toBe("true");
    type("Note");
    await screen.findByText("No results");
    fireEvent.click(screen.getByRole("button", { name: "Match case" }));
    await screen.findByText("1 of 4 · page 1");
    fireEvent.click(screen.getByRole("button", { name: "Whole word" }));
    type("not");
    await screen.findByText("No results");
    cleanup();
    open(1);
    expect(screen.getByRole("button", { name: "Whole word" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("closes with Escape and takes the marks away", async () => {
    const { type, field, shown, onClose } = open(1);
    type("note");
    await vi.waitFor(() => expect(shown.now).not.toBeNull());
    fireEvent.keyDown(field, { key: "Escape" });
    expect(shown.now).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
