// Window-wide saves (quit, restart, switching vault, backup, restore) write the
// open deck too, as they do open pages.

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import type { SlidesEditorProps } from "@kasten-slides/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { flushOpenPage } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";
import { DeckView } from "./DeckView";
import { resetDeckUi } from "./deck-ui";

const seen = vi.hoisted(() => [] as Record<string, unknown>[]);

vi.mock("@kasten-slides/react", async (original) => ({
  ...(await original<typeof import("@kasten-slides/react")>()),
  SlidesEditor: (props: SlidesEditorProps) => {
    seen.push(props as unknown as Record<string, unknown>);
    return <div data-testid="editor" />;
  },
}));
vi.mock("./AiTab", () => ({ AiTab: () => null }));

const DECK = "decks/talk.deck";

beforeEach(() => {
  seen.length = 0;
  useWorkspace.setState({ notes: [], toasts: [], client: { deck: () => Promise.resolve({ path: DECK, text: "{}", hash: "h" }) } as never });
});
afterEach(() => {
  cleanup();
  resetDeckUi();
});

/** The editor's window as far as the deck's view goes. */
const WINDOW = { state: { fullScreen: false }, subscribe: () => () => {} };
/** A session as far as the deck's view goes: how saving stands, and the write. */
const kept = (flush: () => Promise<void>) => ({ flush, state: { saving: { status: "saved" }, deck: { title: "Talk" } }, subscribe: () => () => {} });

/** The editor is there, and the deck's view has done what it does as it shows one: with a session by then, it would write that once itself. */
const editorShown = async () => {
  await waitFor(() => expect(screen.getByTestId("editor")).toBeTruthy());
  await act(async () => {});
};

const open = async () => {
  render(<DeckView path={DECK} />);
  await editorShown();
  return (session: unknown) => act(() => (seen.at(-1)!.onSession as (s: unknown, u: unknown) => void)(session, session ? WINDOW : null));
};

describe("the open deck when the open pages are written", () => {
  it("is saved before the write of the open pages is done", async () => {
    const attach = await open();
    let release!: () => void;
    const flush = vi.fn(() => new Promise<void>((resolve) => (release = resolve)));
    attach(kept(flush));
    let done = false;
    const all = flushOpenPage().then(() => (done = true));
    await Promise.resolve();
    expect(flush).toHaveBeenCalledTimes(1);
    expect(done).toBe(false);
    release();
    await all;
    expect(done).toBe(true);
  });

  it("is still written while its tab is hidden, until that tab is closed", async () => {
    const tab = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <DeckView path={DECK} />
      </Activity>
    );
    const shown = render(tab("visible"));
    await editorShown();
    const flush = vi.fn(async () => {});
    act(() => (seen.at(-1)!.onSession as (s: unknown, u: unknown) => void)(kept(flush), WINDOW));
    shown.rerender(tab("hidden"));
    await flushOpenPage();
    expect(flush).toHaveBeenCalledTimes(1);
    shown.unmount();
    await Promise.resolve();
    await flushOpenPage();
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("is no longer written once the editor is gone", async () => {
    const attach = await open();
    const flush = vi.fn(async () => {});
    attach(kept(flush));
    attach(null);
    await flushOpenPage();
    expect(flush).not.toHaveBeenCalled();
  });

  it("is no longer written once the tab is closed", async () => {
    const attach = await open();
    const flush = vi.fn(async () => {});
    attach(kept(flush));
    cleanup();
    await flushOpenPage();
    expect(flush).not.toHaveBeenCalled();
  });
});
