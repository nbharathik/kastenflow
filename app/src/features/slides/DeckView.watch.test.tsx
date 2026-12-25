// A deck file that changed outside the editor is read and handed to the editor of the deck it belongs to: a read that comes back late,
// after the tab moved to another deck or after a newer read, never reaches the wrong editor or goes over newer text.

import type { SlidesEditorProps } from "@kasten-slides/react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PaneContext } from "../workspace/pane-context";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { focusPane, initialLayout } from "../workspace/tabs";
import { DeckView } from "./DeckView";
import { resetDeckUi } from "./deck-ui";

const seen = vi.hoisted(() => [] as Record<string, unknown>[]);
const watchers = vi.hoisted(() => new Set<(paths: string[]) => void>());

vi.mock("@kasten-slides/react", async (original) => ({
  ...(await original<typeof import("@kasten-slides/react")>()),
  SlidesEditor: (props: SlidesEditorProps) => {
    seen.push(props as unknown as Record<string, unknown>);
    return <div data-testid="editor" data-path={String(props.text)} />;
  },
}));
vi.mock("./AiTab", () => ({ AiTab: () => null }));
vi.mock("./events", async (original) => ({
  ...(await original<typeof import("./events")>()),
  onDeckFiles: (listener: (paths: string[]) => void) => {
    watchers.add(listener);
    return () => void watchers.delete(listener);
  },
  onAssetFiles: () => () => {},
  assetFilesChanged: () => {},
  assetVersion: () => 0,
}));

const A = "decks/a.deck";
const B = "decks/b.deck";
const last = () => seen.at(-1)!;

/** A read of a deck that the test answers when it likes. */
function later() {
  let answer: (text: string) => void = () => {};
  const promise = new Promise<{ path: string; text: string; hash: string }>((resolve) => (answer = (text) => resolve({ path: "x", text, hash: "h" })));
  return { promise, answer };
}

let reads: Map<string, (() => Promise<{ path: string; text: string; hash: string }>)[]>;

beforeEach(() => {
  seen.length = 0;
  watchers.clear();
  reads = new Map();
  const base = initialLayout({ view: "slides", path: A });
  const client = {
    // The first read of a deck is at once (its text is its path); the ones after it are what the test queued.
    deck: (path: string) => {
      const queued = reads.get(path)?.shift();
      return queued ? queued() : Promise.resolve({ path, text: `first of ${path}`, hash: "h" });
    },
  };
  useWorkspace.setState({ ...derive(focusPane(base, base.panes[0]!.id)), notes: [], toasts: [], client: client as never });
});

afterEach(() => {
  cleanup();
  resetDeckUi();
});

const pane = () => useWorkspace.getState().layout.panes[0]!.id;
const view = (path: string) => (
  <PaneContext.Provider value={pane()}>
    <DeckView path={path} />
  </PaneContext.Provider>
);
const session = () => ({ receive: vi.fn(), flush: vi.fn(async () => {}), state: { saving: { status: "saved" }, deck: { title: "Talk" } }, subscribe: () => () => {} });
const hand = async (s: unknown) => {
  // The deck's view has done what it does as it shows an editor: with a session by then, it would write that and read the file once itself.
  await act(async () => {});
  await act(() => (last().onSession as (s: unknown, u: unknown) => void)(s, { openDock: vi.fn(), state: { fullScreen: false }, subscribe: () => () => {} }));
};
const changed = (path: string) => act(() => void [...watchers].forEach((listener) => listener([path])));

describe("a deck file that changed outside", () => {
  it("is handed to the editor that is open", async () => {
    render(view(A));
    await waitFor(() => expect(screen.getByTestId("editor")).toBeTruthy());
    const mine = session();
    await hand(mine);
    reads.set(A, [() => Promise.resolve({ path: A, text: "from outside", hash: "h2" })]);
    await changed(A);
    await waitFor(() => expect(mine.receive).toHaveBeenCalledWith("from outside"));
  });

  it("is handed over when the tab is shown again, with the editor kept as it was", async () => {
    const tab = (mode: "visible" | "hidden") => <Activity mode={mode}>{view(A)}</Activity>;
    const shown = render(tab("visible"));
    await waitFor(() => expect(screen.getByTestId("editor")).toBeTruthy());
    const mine = session();
    await hand(mine);
    shown.rerender(tab("hidden"));
    // Nobody listens while the tab is hidden.
    expect(watchers.size).toBe(0);
    reads.set(A, [() => Promise.resolve({ path: A, text: "changed meanwhile", hash: "h2" })]);
    const editor = screen.getByTestId("editor");
    shown.rerender(tab("visible"));
    await waitFor(() => expect(mine.receive).toHaveBeenCalledWith("changed meanwhile"));
    // What the editor had to write went first, or the file as it was before would have been taken for a change.
    expect(mine.flush.mock.invocationCallOrder[0]!).toBeLessThan(mine.receive.mock.invocationCallOrder[0]!);
    expect(screen.getByTestId("editor")).toBe(editor);
  });

  it("is opened anew when the editor has lost its session while the tab was hidden", async () => {
    const tab = (mode: "visible" | "hidden") => <Activity mode={mode}>{view(A)}</Activity>;
    const shown = render(tab("visible"));
    await waitFor(() => expect(screen.getByTestId("editor")).toBeTruthy());
    await hand({ ...session(), ended: true });
    shown.rerender(tab("hidden"));
    reads.set(A, [() => Promise.resolve({ path: A, text: "as it is now", hash: "h2" })]);
    shown.rerender(tab("visible"));
    await waitFor(() => expect(screen.getByTestId("editor").getAttribute("data-path")).toBe("as it is now"));
  });

  it("does not reach the editor of another deck when the tab moved on before the read came back", async () => {
    const view1 = render(view(A));
    await waitFor(() => expect(screen.getByTestId("editor")).toBeTruthy());
    await hand(session());
    const slow = later();
    reads.set(A, [() => slow.promise]);
    await changed(A);
    // The tab goes to deck B, and its editor is the one that has the session now.
    view1.rerender(view(B));
    await waitFor(() => expect(screen.getByTestId("editor").getAttribute("data-path")).toBe(`first of ${B}`));
    const other = session();
    await hand(other);
    await act(async () => slow.answer("the text of deck A"));
    expect(other.receive).not.toHaveBeenCalled();
  });

  it("never lets an older read go over a newer one", async () => {
    render(view(A));
    await waitFor(() => expect(screen.getByTestId("editor")).toBeTruthy());
    const mine = session();
    await hand(mine);
    const first = later();
    const second = later();
    reads.set(A, [() => first.promise, () => second.promise]);
    await changed(A);
    await changed(A);
    await act(async () => second.answer("newer"));
    await act(async () => first.answer("older"));
    expect(mine.receive.mock.calls.map((call) => call[0])).toEqual(["newer"]);
  });
});
