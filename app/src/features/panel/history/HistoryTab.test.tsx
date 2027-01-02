import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useShell } from "../../../lib/store";
import { stopLooking, useLooking } from "../../history/look-state";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { openHistoryBefore, usePanel } from "../panel-store";
import { openWithPanel, toasts } from "../test-page";

const PATH = "library/notes.md";
const SEED = { [PATH]: "---\ntitle: Notes\n---\nStart\n", "library/fresh.md": "---\ntitle: Fresh\n---\nNothing yet\n" };
const LONG = 40_000;

let vault: MemoryVault;
let clock: number;
const text = async () => (await vault.read(PATH)).text;

/** Saves `body` twenty minutes after the last save, so that it is an entry of its own. */
async function saveVersion(body: string, minutes = 20) {
  clock += minutes * 60_000;
  await vault.saveBody(PATH, body, (await vault.read(PATH)).hash);
}

const list = () => screen.findByRole("grid", { name: "Versions" });
const rows = async () => [...(await list()).querySelectorAll<HTMLElement>(".history-row")];
/** Picks the row number `at`; the rows are waited for first, as nothing is drawn inside `act`. */
async function pick(at: number) {
  const row = (await rows())[at]!;
  await act(async () => void fireEvent.click(row));
}
const layer = () => screen.findByRole("region", { name: /^The page at / }, { timeout: 20_000 });
/** Every row is in view: a test's page has no size to tell it by. */
class AllInView {
  constructor(private readonly tell: (all: { isIntersecting: boolean }[]) => void) {}
  observe() {
    this.tell([{ isIntersecting: true }]);
  }
  unobserve() {}
  disconnect() {}
}

async function confirm() {
  const dialog = await screen.findByRole("dialog", { name: "Restore this version?" });
  await act(async () => void fireEvent.click(within(dialog).getByRole("button", { name: "Restore" })));
}

beforeEach(async () => {
  localStorage.clear();
  vi.stubGlobal("IntersectionObserver", AllInView);
  for (const place of Object.keys(useLooking.getState().at)) stopLooking(place);
  clock = new Date(2026, 8, 24, 8).getTime();
  vault = new MemoryVault(SEED, undefined, () => clock);
  await saveVersion("First draft\nShared line\n");
  await saveVersion("Second draft\nShared line\n");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("History tab", () => {
  it("lists what was done, by whom and how much, the newest first", async () => {
    await openWithPanel(vault, PATH, "history");
    const [newest, oldest, ...more] = await rows();
    expect(more).toHaveLength(0);
    // What each version did, without the page's own title.
    expect(newest!.textContent).toContain("Edited");
    expect(newest!.textContent).not.toContain("Notes");
    expect(newest!.textContent).toContain("You");
    await waitFor(() => expect(newest!.textContent).toContain("+1 −1 words"));
    await waitFor(() => expect(oldest!.textContent).toContain("+4 words"));
  });

  it("shows the page as it was before a change, when that was asked for", async () => {
    await saveVersion("Third draft\nShared line\n");
    const [, second] = await vault.history(PATH);
    await openWithPanel(vault, PATH, "history");
    await list();
    act(() => openHistoryBefore(PATH, second!.id));
    const over = await layer();
    await expect.poll(() => over.textContent, { timeout: 20_000 }).toContain("First");
    expect((await rows())[2]!.getAttribute("aria-current")).toBe("true");
    expect(usePanel.getState().before).toBeNull();
  }, LONG);

  it("shows the page as it was over the page, which stays exactly as it is", async () => {
    const { editor } = await openWithPanel(vault, PATH, "history");
    const main = editor.closest<HTMLElement>(".kasten-page-main")!;
    const words = editor.querySelector<HTMLElement>(".ProseMirror")!;
    const page = editor.textContent;
    main.scrollTop = 120;
    const [newest, oldest] = await rows();
    await act(async () => void fireEvent.click(oldest!));
    const over = await layer();
    expect(main.inert).toBe(true);
    expect(over.closest("[inert]")).toBeNull();
    expect(editor.isConnected).toBe(true);
    await waitFor(() => expect(within(over).getByRole("button", { name: "Older version" })).toHaveProperty("disabled", true));
    await act(async () => void fireEvent.click(within(over).getByRole("button", { name: "Newer version" })));
    expect(newest!.getAttribute("aria-current")).toBe("true");

    await act(async () => void fireEvent.click(within(over).getByRole("button", { name: "Exit history" })));
    expect(screen.queryByRole("region", { name: /^The page at / })).toBeNull();
    expect(main.inert).toBe(false);
    expect(editor.querySelector(".ProseMirror")).toBe(words);
    expect(editor.textContent).toBe(page);
    expect(main.scrollTop).toBe(120);
  }, LONG);

  it("goes back with Escape, and when another page opens", async () => {
    await openWithPanel(vault, PATH, "history");
    await pick(1);
    await layer();
    await act(async () => void fireEvent.keyDown(document.body, { key: "Escape" }));
    expect(screen.queryByRole("region", { name: /^The page at / })).toBeNull();
    await pick(1);
    await layer();
    cleanup();
    await waitFor(() => expect(Object.keys(useLooking.getState().at)).toHaveLength(0));
  }, LONG);

  it("goes back with the panel: when it closes, and when it goes on to its next tab", async () => {
    await openWithPanel(vault, PATH, "history");
    const pane = useWorkspace.getState().layout.focus;
    const gone = () => expect(screen.queryByRole("region", { name: /^The page at / })).toBeNull();
    await pick(1);
    await layer();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Close panel" })));
    gone();
    await act(async () => useShell.getState().openPanel(pane));
    await pick(1);
    await layer();
    await act(async () => usePanel.getState().setTab(pane, "details"));
    gone();
  }, LONG);

  it("restores an older version as a new one, and Undo gives the exact page back", async () => {
    await openWithPanel(vault, PATH, "history");
    const before = await text();
    await pick(1);
    const restore = within(await layer()).getByRole("button", { name: "Restore" });
    await waitFor(() => expect(restore).toHaveProperty("disabled", false));
    fireEvent.click(restore);
    await confirm();

    await expect.poll(text).toContain("---\nFirst draft\nShared line\n");
    await expect.poll(toasts).toEqual(expect.arrayContaining([expect.stringMatching(/^Restored the page from /)]));
    expect(screen.queryByRole("region", { name: /^The page at / })).toBeNull();
    // The page shows the restored text, and the restore is a version of its own.
    await expect.poll(() => screen.getByTestId("page-editor").textContent, { timeout: 20_000 }).toContain("First draft");
    await expect.poll(async () => (await rows()).map((row) => /Restored|Edited/.exec(row.textContent!)?.[0]), { timeout: 5000 }).toEqual(["Restored", "Edited", "Edited"]);

    await act(async () => useWorkspace.getState().toasts.at(-1)!.action!.run());
    expect(await text()).toBe(before);
    await expect.poll(() => screen.getByTestId("page-editor").textContent, { timeout: 20_000 }).toContain("Second draft");
  }, LONG);

  it("does not undo a restore once the page says something else", async () => {
    await openWithPanel(vault, PATH, "history");
    await pick(1);
    const restore = within(await layer()).getByRole("button", { name: "Restore" });
    await waitFor(() => expect(restore).toHaveProperty("disabled", false));
    fireEvent.click(restore);
    await confirm();
    await expect.poll(toasts).toEqual(expect.arrayContaining([expect.stringMatching(/^Restored the page from /)]));
    const { action } = useWorkspace.getState().toasts.at(-1)!;
    await saveVersion("Written since\n");
    await act(async () => action!.run());
    expect(await text()).toContain("Written since\n");
    expect(toasts().at(-1)).toMatch(/^Not undone/);
  }, LONG);

  it("names a version, and finds it by its name", async () => {
    await openWithPanel(vault, PATH, "history");
    expect(screen.queryByRole("button", { name: "Named" })).toBeNull();
    await pick(1);
    fireEvent.click(within(await layer()).getByRole("button", { name: "Name…" }));
    const field = screen.getByRole("textbox", { name: "Name of this version" });
    fireEvent.change(field, { target: { value: "Before the committee" } });
    await act(async () => void fireEvent.submit(field.closest("form")!));
    await waitFor(async () => expect((await rows())[1]!.textContent).toContain("Before the committee"));
    fireEvent.click(await screen.findByRole("button", { name: "Named" }));
    expect(await rows()).toHaveLength(1);
  }, LONG);

  it("folds small saves close together, and unfolds them", async () => {
    await saveVersion("Third draft\nShared line\n", 3);
    await openWithPanel(vault, PATH, "history");
    expect(await rows()).toHaveLength(2);
    const [first] = await rows();
    expect(first!.textContent).toContain("2 saves");
    fireEvent.click(within(first!).getByRole("button", { name: "Show the 2 saves in it", hidden: true }));
    expect(await rows()).toHaveLength(4);
  });

  it("tells an agent's versions by its name, and shows only those when asked", async () => {
    const mine = await vault.history(PATH);
    const agent = { id: "a9f3c1d", summary: "section: Notes § Plan", message: "section: Notes § Plan", author: "agent:claude-code", time: clock, agent: true, session: "s1", op: "replace_section", approvedBy: null, undoes: null };
    vi.spyOn(vault, "history").mockResolvedValue([agent, ...mine]);
    await openWithPanel(vault, PATH, "history");
    const [newest, second] = await rows();
    expect(newest!.textContent).toContain("claude-code");
    expect(newest!.textContent).toContain("Rewrote a section § Plan");
    expect(second!.textContent).toContain("You");
    fireEvent.click(screen.getByRole("button", { name: "Agents" }));
    expect(await rows()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Me" }));
    expect(await rows()).toHaveLength(2);
  });

  it("asks for older versions when there may be more", async () => {
    const all = Array.from({ length: 70 }, (_, i) => ({ id: `v${i}`, summary: `create: Notes ${i}`, message: "", author: "You", time: clock - i * 60_000, agent: false, session: null, op: null, approvedBy: null, undoes: null }));
    const history = vi.spyOn(vault, "history").mockImplementation(async (_path, limit = 100) => all.slice(0, limit));
    await openWithPanel(vault, PATH, "history");
    expect(await rows()).toHaveLength(50);
    fireEvent.click(screen.getByRole("button", { name: "Show older" }));
    await waitFor(async () => expect(await rows()).toHaveLength(70));
    expect(history).toHaveBeenLastCalledWith(PATH, 100);
    expect(screen.queryByRole("button", { name: "Show older" })).toBeNull();
  });

  it("says when a page has no versions yet", async () => {
    await openWithPanel(vault, "library/fresh.md", "history");
    expect(await screen.findByText("No versions yet")).toBeTruthy();
  });
});
