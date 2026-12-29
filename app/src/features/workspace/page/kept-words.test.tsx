// Words that an earlier run of the app could not save: the next start says that
// they are here, and each can be opened (put back where it belongs), copied or
// dropped. Nothing is let go before it is in the vault or was dropped.

import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { newDraft } from "../drafts";
import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { KeptWords } from "./KeptWords";
import { showKeptWords, tellKeptWords, useKeptWords } from "./kept-words";
import { flushOpenPage, unsavedNow } from "./open-page";
import { keepUnsaved, leftUnsaved, nextRun, unsavedFor, writeUnsavedNow, type Unsaved } from "./unsaved";
import { useNoteSession } from "./use-note-session";

const PLAN = "library/plan.md";
const SEED = { [PLAN]: "---\nid: 01K5Y2WE1C0MEPLAN000000001\ntitle: Plan\n---\nBuy milk\n\nWalk\n", "boards/ideas.canvas": '{"nodes":[],"edges":[]}' };

/** The preview vault, standing in for the desktop app's, which keeps typing. */
class DesktopVault extends MemoryVault {
  override readonly kind = "vault" as unknown as "preview";
}

let vault: DesktopVault;
const workspace = () => useWorkspace.getState();
const notices = () => workspace().toasts.map((t) => t.text);

async function start(): Promise<void> {
  vault = new DesktopVault(SEED);
  await workspace().connect({ client: vault });
  useWorkspace.setState({ toasts: [] });
  useKeptWords.setState({ open: false, list: [] });
}

/** The app ended with these not saved, and starts again. */
function left(...kept: [string, Partial<Unsaved>][]): void {
  for (const [path, unsaved] of kept) keepUnsaved(path, { body: "Words\n", base: "old", id: null, at: Date.now() - 60_000, ...unsaved });
  writeUnsavedNow();
  nextRun();
}

const press = async (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const look = () => {
  render(<KeptWords />);
  act(showKeptWords);
};
const bodyOf = async (path: string) => splitFrontmatter((await vault.read(path)).text).body;

beforeEach(start);
afterEach(() => {
  cleanup();
  localStorage.clear();
  nextRun();
  vi.restoreAllMocks();
});

describe("words left by an earlier run", () => {
  it("are said once at the start, until they were looked at", () => {
    tellKeptWords();
    expect(notices()).toEqual([]);
    left([PLAN, { title: "Plan" }]);
    tellKeptWords();
    expect(notices()).toEqual(["Words from “Plan” were not saved last time"]);
    left(["draft:1", { draft: { kind: "page", title: "" } }]);
    tellKeptWords();
    expect(notices().at(-1)).toBe("Words from 2 pages were not saved last time");

    act(() => void workspace().toasts.at(-1)!.action!.run());
    expect(useKeptWords.getState()).toMatchObject({ open: true });
    useWorkspace.setState({ toasts: [] });
    tellKeptWords();
    expect(notices()).toEqual([]);
    // Shown is not gone: they are in the list until they are opened or dropped.
    expect(leftUnsaved()).toHaveLength(2);
  });

  it("of a page that was never made are kept as they are typed, and become that page", async () => {
    vi.spyOn(vault, "create").mockRejectedValue(new Error("No space left on device"));
    const path = newDraft({ kind: "page", title: "", project: null });
    const { result, unmount } = renderHook(() => useNoteSession(workspace().client!, path));
    await waitFor(() => expect(result.current.loaded).not.toBeNull());
    result.current.session.current!.editBody("The first words of a new page\n");
    expect(await act(() => flushOpenPage())).toMatchObject([{ path }]);
    // The app goes: nothing of the page is in the vault.
    unmount();
    writeUnsavedNow();
    nextRun();
    vi.restoreAllMocks();
    await start();

    tellKeptWords();
    expect(notices()).toEqual(["Words from “Untitled” were not saved last time"]);
    look();
    expect(screen.getByText(/The first words of a new page/)).toBeTruthy();
    await press("Open “Untitled”");
    const made = workspace().place.path!;
    expect(await bodyOf(made)).toBe("The first words of a new page\n");
    expect(leftUnsaved()).toEqual([]);
    expect(useKeptWords.getState().open).toBe(false);
  });

  it("go back into their page beside what changed in it since", async () => {
    const { hash, text } = await vault.read(PLAN);
    const id = (await vault.read(PLAN)).meta.id;
    left([PLAN, { title: "Plan", body: splitFrontmatter(text).body.replace("Buy milk", "Buy milk and bread"), base: hash, id }]);
    await vault.saveBody(PLAN, "Buy milk\n\nWalk far\n", hash);
    look();
    await press("Open “Plan”");
    expect(await bodyOf(PLAN)).toBe("Buy milk and bread\n\nWalk far\n");
    expect(workspace().place.path).toBe(PLAN);
    expect(leftUnsaved()).toEqual([]);
  });

  it("open their page where its new title puts it, and stay while that title cannot be saved", async () => {
    const { hash, meta } = await vault.read(PLAN);
    left([PLAN, { title: "Plan", retitled: "Route", body: "Buy bread\n\nWalk\n", base: hash, id: meta.id }]);
    const rename = vi.spyOn(workspace(), "rename").mockResolvedValue(false);
    look();
    await press("Open “Route”");
    expect(leftUnsaved()).toHaveLength(1);
    rename.mockRestore();
    await press("Open “Route”");
    expect(workspace().place.path).toBe("library/route.md");
    expect(await bodyOf("library/route.md")).toBe("Buy bread\n\nWalk\n");
    expect(leftUnsaved()).toEqual([]);
  });

  it("become a page of their own when theirs is gone, or is another page now", async () => {
    left([PLAN, { title: "Plan", id: "01K5Y2WE1C0MEOTHER00000001" }], ["library/gone.md", { title: "Gone", body: "Kept\n" }]);
    look();
    await press("Open “Gone”");
    expect(await bodyOf(workspace().place.path!)).toBe("Kept\n");
    act(showKeptWords);
    await press("Open “Plan”");
    expect(await bodyOf(PLAN)).toBe("Buy milk\n\nWalk\n");
    expect((await vault.list()).map((n) => n.title)).toEqual(expect.arrayContaining(["Gone (recovered)", "Plan (recovered)"]));
  });

  it("stay when they cannot be put back, and say why", async () => {
    left(["draft:1", { title: "Trip" }]);
    vi.spyOn(vault, "create").mockRejectedValue(new Error("No space left on device"));
    look();
    await press("Open “Trip”");
    expect(workspace().toasts.at(-1)).toMatchObject({ failed: true, text: "Could not put the words of “Trip” back: No space left on device" });
    expect(leftUnsaved()).toHaveLength(1);
  });

  it("of a whiteboard go on it as a sticky", async () => {
    left(["boards/ideas.canvas", { title: "Ideas", body: "A thought", base: "", words: true }]);
    look();
    await press("Open “Ideas”");
    expect((await vault.board("boards/ideas.canvas")).nodes.map((n) => n.text)).toEqual(["A thought"]);
    expect(leftUnsaved()).toEqual([]);
  });

  it("can be copied, and dropped with an Undo", async () => {
    const copied = vi.fn(async () => {});
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { clipboard: { writeText: copied } }));
    left([PLAN, { title: "Plan", body: "Milk\n", at: 2 }], ["library/list.md", { title: "List", at: 1 }], ["diagrams/flow.drawio", { body: "<mxfile/>", at: 0 }]);
    look();
    const [plan, , flow] = screen.getAllByRole("listitem");
    // A drawing is not for reading: its editor puts it back.
    expect(within(flow!).queryByRole("button", { name: /Copy/ })).toBeNull();
    fireEvent.click(within(plan!).getByRole("button", { name: "Copy the words of “Plan”" }));
    await waitFor(() => expect(copied).toHaveBeenCalledWith("Milk\n"));

    screen.getByRole("button", { name: "Drop the words of “Plan”" }).focus();
    await press("Drop the words of “Plan”");
    // The keyboard goes on at the next one.
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open “List”" }));
    expect(leftUnsaved().map((one) => one.path)).toEqual(["library/list.md", "diagrams/flow.drawio"]);
    const notice = workspace().toasts.at(-1)!;
    expect(notice.text).toBe("Dropped the words of “Plan”");
    act(() => void notice.action!.run());
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    vi.unstubAllGlobals();
  });
});

describe("words the editor could not turn into the page's Markdown", () => {
  const BODY = "Buy milk\n\nWalk\n";
  const open = async () => {
    const page = renderHook(() => useNoteSession(vault, PLAN));
    await waitFor(() => expect(page.result.current.loaded?.body).toBe(BODY));
    return page;
  };

  it("are set aside as the page is left, and never put in place of the page", async () => {
    const first = await open();
    act(() => first.result.current.session.current!.failEdit("Buy milk and a table", "This page could not be written"));
    expect(unsavedFor(PLAN)).toMatchObject({ body: "Buy milk and a table", words: true });
    first.unmount();
    await waitFor(() => expect(notices()).toContain("“Plan” could not be saved as it was typed, so its words are kept on this computer"));
    // Trying again would not help: they do not hold back an update or another vault.
    expect(unsavedNow()).toEqual([]);

    const second = await open();
    second.result.current.session.current!.editBody("Buy milk\n\nRun\n");
    await act(() => flushOpenPage());
    expect(await bodyOf(PLAN)).toBe("Buy milk\n\nRun\n");
    expect(leftUnsaved()).toMatchObject([{ path: PLAN, body: "Buy milk and a table" }]);

    look();
    await press("Open “Plan”");
    expect(workspace().place.path).not.toBe(PLAN);
    expect(await bodyOf(workspace().place.path!)).toContain("Buy milk and a table");
    expect(await bodyOf(PLAN)).toBe("Buy milk\n\nRun\n");
    expect(leftUnsaved()).toEqual([]);
  });

  it("stay in the list when a crash left them and the page is opened and typed in", async () => {
    const { hash, meta } = await vault.read(PLAN);
    left([PLAN, { title: "Plan", body: "Buy milk and a table", base: hash, id: meta.id, words: true }]);
    const page = await open();
    page.result.current.session.current!.editBody("Buy milk\n\nRun\n");
    await act(() => flushOpenPage());
    writeUnsavedNow();
    expect(await bodyOf(PLAN)).toBe("Buy milk\n\nRun\n");
    expect(leftUnsaved()).toMatchObject([{ path: PLAN, title: "Plan", body: "Buy milk and a table" }]);
  });
});
