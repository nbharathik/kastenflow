// A page opened at a spot: a heading a link names, or words (a to-do, a
// search result), which light up for a moment while the find bar stays shut.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { searchedWords, usePageJump } from "./jump";
import { NotePage } from "./NotePage";
import { pageLinks } from "./page-links";
import { pageParts } from "./page-parts";

const PATH = "library/trip.md";
const BODY = "Intro line.\n\n## Packing\n\nBring the tent.\n\n## Route\n\nTake the coast road past the lighthouse.\n";

let vault: MemoryVault;

async function open(jump: { heading?: string; find?: string[]; bar?: boolean }) {
  await useWorkspace.getState().connect({ client: vault });
  useWorkspace.getState().openPath(PATH);
  usePageJump.setState({ jump: { path: PATH, ...jump, at: Date.now() } });
  render(<NotePage client={vault} path={PATH} />);
  const editor = await screen.findByTestId("page-editor", {}, { timeout: 20_000 });
  await expect.poll(() => editor.querySelector(".ProseMirror") !== null, { timeout: 20_000 }).toBe(true);
  return editor;
}

// The panel, the find bar and their like are at hand, as in a window that has been at rest.
beforeAll(pageParts);
beforeEach(() => {
  localStorage.clear();
  vault = new MemoryVault({ [PATH]: `---\ntitle: Trip\n---\n${BODY}` });
});
afterEach(cleanup);

describe("opening a page at a spot", () => {
  it("puts the caret in the heading a link names", async () => {
    await open({ heading: "route" });
    await expect.poll(() => window.getSelection()?.anchorNode?.parentElement?.closest("h2")?.textContent).toBe("Route");
    expect(usePageJump.getState().jump).toBeNull();
  });

  it("goes to the block a link names, and says when it is gone", async () => {
    vault = new MemoryVault({ [PATH]: `---\ntitle: Trip\n---\n${BODY.replace("lighthouse.", "lighthouse. ^coast")}` });
    await open({ heading: "^coast" });
    await expect.poll(() => window.getSelection()?.anchorNode?.parentElement?.closest("p")?.textContent).toMatch(/^Take the coast road/);
    cleanup();
    await open({ heading: "^gone" });
    await expect.poll(() => useWorkspace.getState().toasts?.map((t) => t.text).join()).toContain("no longer on this page");
  });

  const lit = (editor: HTMLElement) => [...editor.querySelectorAll(".kasten-find-match")].map((mark) => mark.textContent);
  const bar = () => screen.queryByRole("search", { name: "Find in page" });

  it("lights the words for a moment, with the caret after them, and does not open the find bar", async () => {
    const editor = await open({ find: ["coast lighthouse", "lighthouse", "coast"] });
    await expect.poll(() => lit(editor)).toEqual(["lighthouse"]);
    expect(editor.contains(document.activeElement)).toBe(true);
    const caret = window.getSelection()!;
    expect(caret.isCollapsed).toBe(true);
    expect(caret.anchorNode?.textContent?.slice(0, caret.anchorOffset)).toMatch(/lighthouse$/);
    expect(bar()).toBeNull();
    await expect.poll(() => lit(editor), { timeout: 6000 }).toEqual([]);
    expect(bar()).toBeNull();
  });

  it("puts the light out as soon as the person goes on, and Ctrl+F then finds the same words", async () => {
    const editor = await open({ find: ["tent"] });
    await expect.poll(() => lit(editor)).toEqual(["tent"]);
    fireEvent.pointerDown(editor);
    expect(lit(editor)).toEqual([]);
    fireEvent.keyDown(document.activeElement!, { key: "f", code: "KeyF", ctrlKey: true });
    const field = await screen.findByRole("textbox", { name: "Find in page" });
    expect((field as HTMLInputElement).value).toBe("tent");
    await act(async () => {});
    expect(screen.getByText("1 of 1")).toBeTruthy();
  });

  it("goes on in the find bar for a person who came from one", async () => {
    await open({ find: ["lighthouse"], bar: true });
    const field = await screen.findByRole("textbox", { name: "Find in page" });
    expect((field as HTMLInputElement).value).toBe("lighthouse");
    await act(async () => {});
    expect(screen.getByText("1 of 1")).toBeTruthy();
  });
});

describe("a link to a heading", () => {
  it("opens its page and asks for the heading, on another page or this one", async () => {
    await useWorkspace.getState().connect({ client: vault });
    pageLinks(() => "library/other.md").open("Trip", "here", "Route");
    expect(usePageJump.getState().jump).toMatchObject({ path: PATH, heading: "Route" });
    expect(useWorkspace.getState().place.path).toBe(PATH);
    pageLinks(() => PATH).open("", "here", "Packing");
    expect(usePageJump.getState().jump).toMatchObject({ path: PATH, heading: "Packing" });
  });
});

describe("the words a search asked for", () => {
  it("drops filters and tries the phrase, then each word, longest first", () => {
    expect(searchedWords('coast road tag:travel -draft "lighthouse"')).toEqual(["coast road lighthouse", "lighthouse", "coast", "road"]);
    expect(searchedWords("  ")).toEqual([]);
  });
});
