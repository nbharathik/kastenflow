// How a page's saves stand is told under the page's path, and that path changes
// while the page is open: a draft becomes its page, a page is renamed or moved.
// Nothing may stay behind under the old one: the status bar would say "Saving…"
// until the app is started again, and an automatic "Get latest" would wait as long.

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useShell } from "../../../lib/store";
import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { derive } from "../store-layout";
import { initialLayout } from "../tabs";
import type { PageSession } from "./page-session";
import { saveNow } from "./save-notice";
import { useNoteSession } from "./use-note-session";

const PAGE = "library/a.md";
const CARD = "inbox/untitled-3.md";
const SEED = {
  [PAGE]: "---\nid: 01K5Y2WE1C0ME000000000001\ntitle: A\n---\nHello.\n",
  [CARD]: "---\nid: 01K5Y2WE1C0ME000000000002\ntitle: Untitled\ntype: card\n---\n",
  "projects/trip/_project.md": "---\nid: 01K5Y2WE1C0ME000000000003\ntitle: Trip\ntype: project\n---\nThe big trip\n",
};

let vault: MemoryVault;
const ws = () => useWorkspace.getState();
const waiting = () => useShell.getState().saveStates;

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault(SEED);
  useShell.setState({ saveStates: {} });
  useWorkspace.setState({ ...derive(initialLayout()), notes: [], recent: [], toasts: [] });
  await ws().connect({ client: vault });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** A page open at `path`, as a tab or a card on a board shows it. */
async function open(path: string) {
  const client = ws().client!;
  const hook = renderHook((props) => useNoteSession(client, props.path), { initialProps: { path } });
  await waitFor(() => expect(hook.result.current.session.current).toBeTruthy());
  return { ...hook, session: () => hook.result.current.session.current as PageSession };
}

const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 30))));

describe("nothing says a page is still being saved once it is", () => {
  it("a new page, its title typed and then its first line", async () => {
    act(() => ws().newPage());
    const page = await open(ws().place.path!);
    act(() => page.session().rename("Garden plans"));
    let titled = Promise.resolve();
    act(() => void (titled = page.session().flush()));
    // The line is typed while the title makes the page.
    act(() => page.session().editBody("First line\n"));
    await act(() => titled);
    page.rerender({ path: ws().place.path! });
    await act(() => page.session().flush());
    expect((await vault.read(page.session().path)).text).toContain("First line");
    expect(waiting()).toEqual({});
  });

  it("a page renamed by its title", async () => {
    const page = await open(PAGE);
    act(() => {
      page.session().rename("Another name");
      page.session().editBody("Hello again.\n");
    });
    await act(() => page.session().flush());
    expect(page.session().path).toBe("library/another-name.md");
    expect(waiting()).toEqual({});
  });

  it("a new card on a board, named and typed in", async () => {
    const card = await open(CARD);
    act(() => card.session().rename("An idea"));
    let named = Promise.resolve();
    act(() => void (named = card.session().flush()));
    act(() => card.session().editBody("What it is about\n"));
    await act(() => named);
    await act(() => card.session().flush());
    expect(waiting()).toEqual({});
  });

  it("a page moved from the sidebar while typing waits", async () => {
    const page = await open(PAGE);
    act(() => page.session().editBody("Hello again.\n"));
    expect(waiting()).toEqual({ [PAGE]: "edited" });
    await act(async () => void (await ws().move(PAGE, "trip")));
    act(() => page.session().editBody("Hello again, from the trip.\n"));
    await act(() => page.session().flush());
    expect(page.session().path).toContain("projects/trip/");
    expect((await vault.read(page.session().path)).text).toContain("from the trip");
    expect(waiting()).toEqual({});
  });

  it("a page moved to the trash with a change that its file cannot take", async () => {
    const page = await open(PAGE);
    act(() => page.session().editBody("Hello again.\n"));
    await act(async () => void (await ws().trash(PAGE)));
    page.unmount();
    await settle();
    expect(waiting()).toEqual({});
  });

  it("a page closed as it was being typed in", async () => {
    const page = await open(PAGE);
    act(() => page.session().editBody("Hello again.\n"));
    page.unmount();
    await waitFor(() => expect(waiting()).toEqual({}));
    expect((await vault.read(PAGE)).text).toContain("Hello again.");
  });
});

describe("what is still not saved goes on being said", () => {
  it("when the page is shown twice and the other pane has written its own", async () => {
    const one = await open(PAGE);
    const other = await open(PAGE);
    vi.spyOn(vault, "saveBody").mockRejectedValueOnce(new Error("The disk is full"));
    act(() => one.session().editBody("Hello from the left.\n"));
    await act(() => one.session().flush());
    await act(() => other.session().flush());
    other.unmount();
    await settle();
    expect(waiting()).toEqual({ [PAGE]: "failed" });
    await act(() => one.session().flush());
    expect(waiting()).toEqual({});
  });

  it("when its page was closed after a save that failed, until the save is made", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const page = await open(PAGE);
      vi.spyOn(vault, "saveBody").mockRejectedValueOnce(new Error("The disk is full"));
      act(() => page.session().editBody("Hello again.\n"));
      page.unmount();
      await waitFor(() => expect(waiting()).toEqual({ [PAGE]: "failed" }));
      await act(async () => void (await vi.advanceTimersByTimeAsync(2_500)));
      expect((await vault.read(PAGE)).text).toContain("Hello again.");
      expect(waiting()).toEqual({});
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the notice that a page could not be saved", () => {
  const texts = () => ws().toasts.map((t) => t.text);
  const PAUSE = 5;

  it("names the page, comes once however often it fails, and goes once the page is saved", async () => {
    const page = await open(PAGE);
    const broken = vi.spyOn(vault, "saveBody").mockRejectedValue(new Error("The disk is full."));
    act(() => page.session().editBody("Hello, and more.\n"));
    await act(() => page.session().flush());
    expect(texts()).toEqual(["“A” could not be saved: The disk is full. What you typed is kept, and KastenFlow tries again by itself"]);
    expect(ws().toasts[0]).toMatchObject({ failed: true, action: { label: "Try again" } });

    // Closed by the person, and typed on: the page's row says it, not a notice at each pause.
    act(() => ws().dismiss(ws().toasts[0]!.id));
    act(() => page.session().editBody("Hello, and more yet.\n"));
    await act(() => page.session().flush());
    expect(texts()).toEqual([]);

    // Asked for, it is said again; and it goes with the save that works.
    await act(() => saveNow());
    expect(ws().toasts).toHaveLength(1);
    broken.mockRestore();
    await act(async () => {
      await saveNow();
      await new Promise((done) => setTimeout(done, PAUSE));
    });
    expect(texts()).toEqual([]);
    expect((await vault.read(PAGE)).text).toContain("Hello, and more yet.");
  });

  it("goes by itself with the next try", async () => {
    const page = await open(PAGE);
    vi.spyOn(vault, "saveBody").mockRejectedValueOnce(new Error("The disk is full."));
    act(() => page.session().editBody("Hello, and more.\n"));
    await act(() => page.session().flush());
    expect(texts()).toHaveLength(1);
    await act(() => page.session().flush());
    await settle();
    expect(texts()).toEqual([]);
  });
});
