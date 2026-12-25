// A document in a narrow pane: one of the text and the PDF at a time, the
// files folded away, and nothing made anew by switching.

import { EditorView } from "@codemirror/view";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PaneContext } from "../../features/workspace/pane-context";
import { NARROW } from "./narrow";
import { useLatexPrefs } from "./prefs";
import { DOC, fakeBackend, INTRO, MAIN } from "./test-support";
import { Workspace } from "./Workspace";

vi.mock("./preview/pdf-deps", () => ({ pdfDeps: { open: async () => Promise.reject(new Error("no PDF")), paint: async () => {} } }));

let width = 0;
let resized: (() => void)[] = [];

beforeEach(() => {
  resized = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly heard: () => void) {}
      observe(el: Element) {
        if (el.classList.contains("latex-view")) resized.push(this.heard);
      }
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => new DOMRect(0, 0, width, 600));
  useLatexPrefs.getState().set({ autoBuild: false, treeOpen: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const sized = (next: number) => {
  width = next;
  act(() => resized.forEach((heard) => heard()));
};
const files = () => screen.queryByRole("navigation", { name: "Files in this document" });
const show = () => screen.queryByRole("group", { name: "Show" });
const shown = (view: { container: HTMLElement }) => view.container.querySelector<HTMLElement>(".latex-body")!.dataset.shown;
const open = (pane: string) =>
  render(
    <PaneContext value={pane}>
      <Workspace backend={fakeBackend().backend} doc={DOC} file={MAIN} />
    </PaneContext>,
  );

it("has one switch between the text and the PDF, and keeps what was typed", async () => {
  width = NARROW + 200;
  const view = open("one");
  await waitFor(() => expect(files()).not.toBeNull());
  expect(show()).toBeNull();
  const cm = await waitFor(() => EditorView.findFromDOM(view.container.querySelector<HTMLElement>(".cm-editor")!)!);

  sized(NARROW - 100);
  expect(files()).toBeNull();
  expect(shown(view)).toBe("text");
  act(() => cm.dispatch({ changes: { from: 0, insert: "% typed\n" } }));
  fireEvent.click(within(show()!).getByRole("button", { name: "PDF" }));
  expect(shown(view)).toBe("pdf");
  fireEvent.click(within(show()!).getByRole("button", { name: "Text" }));
  expect(EditorView.findFromDOM(view.container.querySelector<HTMLElement>(".cm-editor")!)).toBe(cm);
  expect(cm.state.doc.toString()).toContain("% typed");

  // A hidden tab has no size: that says nothing about its pane.
  sized(0);
  expect(show()).not.toBeNull();
  sized(NARROW);
  expect(show()).toBeNull();
  expect(files()).not.toBeNull();
});

it("remembers the choice for each pane", async () => {
  width = NARROW - 1;
  const first = open("left");
  await waitFor(() => expect(show()).not.toBeNull());
  fireEvent.click(within(show()!).getByRole("button", { name: "PDF" }));
  first.unmount();
  const other = open("right");
  await waitFor(() => expect(show()).not.toBeNull());
  expect(shown(other)).toBe("text");
  other.unmount();
  const again = open("left");
  await waitFor(() => expect(show()).not.toBeNull());
  expect(shown(again)).toBe("pdf");
});

it("opens the files over the document, and picking one or Escape puts them away", async () => {
  width = NARROW - 1;
  const view = open("files");
  await waitFor(() => expect(show()).not.toBeNull());
  fireEvent.click(within(show()!).getByRole("button", { name: "PDF" }));
  fireEvent.click(screen.getByRole("button", { name: "Show the files" }));
  fireEvent.keyDown(within(files()!).getByRole("button", { name: "main.tex" }), { key: "Escape" });
  expect(files()).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Show the files" }));

  fireEvent.click(screen.getByRole("button", { name: "Show the files" }));
  fireEvent.click(within(show()!).getByRole("button", { name: "PDF" }));
  expect(files()).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Show the files" }));
  await act(async () => fireEvent.click(within(files()!).getByRole("button", { name: "intro.tex" })));
  expect(files()).toBeNull();
  // The file that was picked is what is shown.
  expect(shown(view)).toBe("text");
  await waitFor(() => expect(view.container.querySelector(".cm-content")!.getAttribute("aria-label")).toContain(INTRO.split("/").at(-1)));
  // How it looks where there is room is another setting.
  expect(useLatexPrefs.getState().treeOpen).toBe(true);
});
