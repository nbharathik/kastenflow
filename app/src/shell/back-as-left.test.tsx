// Back returns to a page or a list as it was left: its scroll, the caret, the
// words in its filter. Going to it anew starts it afresh.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { loadNotePage } from "../features/workspace/page/LazyNotePage";
import { MemoryVault } from "../features/workspace/preview/memory-vault";
import { useWorkspace } from "../features/workspace/store";
import { derive } from "../features/workspace/store-layout";
import { initialLayout } from "../features/workspace/tabs";
import { PaneBody } from "./PaneBody";

const FIRST = "library/first.md";
const SECOND = "library/second.md";
const SEED = {
  [FIRST]: "---\ntitle: First\ntags: [plant]\n---\nWords of the first page.\n",
  [SECOND]: "---\ntitle: Second\ntags: [river]\n---\nWords of the second page.\n",
};
const LONG = { timeout: 20_000 };

/** The tab in front, as a pane draws it. */
function Front() {
  const pane = useWorkspace((s) => s.layout.panes[0]!);
  const tab = pane.tabs.find((t) => t.id === pane.active)!;
  return <PaneBody pane={pane} tab={tab} fadeOnMount={false} setDropping={() => {}} />;
}

const step = (run: () => void) => act(async () => run());
const page = () => document.querySelector<HTMLElement>(".kasten-page-main")!;
const text = () => screen.getByTestId("page-editor").querySelector<HTMLElement>(".ProseMirror")!;
const shows = (words: string) => waitFor(() => expect(text().textContent).toContain(words), LONG);

beforeAll(async () => {
  // Loaded on first use, which can take minutes on a busy machine.
  await loadNotePage();
}, 240_000);
beforeEach(async () => {
  localStorage.clear();
  useWorkspace.setState({ ...derive(initialLayout()), notes: [], recent: [], stack: [], stackOpen: false });
  await useWorkspace.getState().connect({ client: new MemoryVault(SEED) });
});
afterEach(cleanup);

describe("going back", () => {
  it("shows a page where it was left, and one opened anew at its top", async () => {
    render(<Front />);
    await step(() => useWorkspace.getState().openPath(FIRST));
    await shows("first page");
    fireEvent.scroll(page(), { target: { scrollTop: 420 } });
    act(() => text().focus());

    await step(() => useWorkspace.getState().openPath(SECOND));
    await shows("second page");
    expect(page().scrollTop).toBe(0);

    await step(() => useWorkspace.getState().goBack());
    await shows("first page");
    expect(page().scrollTop).toBe(420);
    expect(document.activeElement).toBe(text());

    await step(() => useWorkspace.getState().openPath(SECOND));
    await shows("second page");
    await step(() => useWorkspace.getState().openPath(FIRST));
    await shows("first page");
    expect(page().scrollTop).toBe(0);
  }, 60_000);

  it("shows a list with its scroll and the words in its filter, and one gone to anew without those words", async () => {
    render(<Front />);
    await step(() => useWorkspace.getState().go({ view: "tags" }));
    const filter = () => screen.findByRole<HTMLInputElement>("searchbox", {}, LONG);
    fireEvent.change(await filter(), { target: { value: "riv" } });
    const box = () => document.querySelector<HTMLElement>("[data-scroll-root]")!;
    fireEvent.scroll(box(), { target: { scrollTop: 300 } });

    await step(() => useWorkspace.getState().openPath(SECOND));
    await shows("second page");
    await step(() => useWorkspace.getState().goBack());
    expect((await filter()).value).toBe("riv");
    expect(box().scrollTop).toBe(300);

    await step(() => useWorkspace.getState().openPath(SECOND));
    await step(() => useWorkspace.getState().go({ view: "tags" }));
    expect((await filter()).value).toBe("");
  }, 60_000);
});
