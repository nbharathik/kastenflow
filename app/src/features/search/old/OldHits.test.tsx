import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { OldText } from "../../../lib/vault/types";
import { usePanel } from "../../panel/panel-store";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { undoLast } from "../../workspace/undo";
import { OldHits } from "./OldHits";

const PATH = "library/harbour.md";
const KEY = "Anna keeps the harbour key under the flowerpot.";
const hit = (more: Partial<OldText> = {}): OldText => ({ path: PATH, title: "Harbour", gone: false, text: KEY, marks: [[15, 22]], commit: "c2", removed: Date.UTC(2020, 4, 2, 12), before: "c1", by: "claude-code", ...more });

let vault: MemoryVault;
let hits: OldText[];
const body = async (path = PATH) => (await vault.read(path)).text;
const toasts = () => useWorkspace.getState().toasts.map((t) => t.text);

beforeEach(async () => {
  localStorage.clear();
  hits = [hit()];
  vault = new MemoryVault({ [PATH]: "---\ntitle: Harbour\n---\n# Keys\n\nNothing here.\n\n# Boats\n\nOne boat.\n" });
  vi.spyOn(vault, "searchOldText").mockImplementation(async () => hits);
  vi.spyOn(vault, "version").mockImplementation(async () => `---\ntitle: Harbour\n---\n# Keys\n\n${KEY}\n\n# Boats\n`);
  useWorkspace.setState({ place: { view: "home" }, back: [], forward: [], toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
});
afterEach(cleanup);

describe("In old versions", () => {
  it("lists the removed text with its words lit, its page, the day and who", async () => {
    render(<OldHits query="harbour" />);
    const list = await screen.findByRole("grid", { name: "In old versions" });
    const row = within(list).getAllByRole("row")[1]!;
    expect(row.textContent).toContain(KEY);
    expect(row.querySelector("mark")!.textContent).toBe("harbour");
    expect(row.textContent).toMatch(/Harbour · Removed .*2020 by claude-code/);
  });

  it("puts the text back under its old heading, says where, and takes it out again", async () => {
    render(<OldHits query="harbour" />);
    fireEvent.click(await screen.findByRole("button", { name: "Restore into the page" }));
    await expect.poll(toasts).toContain("Put back in “Harbour”, at the end of “Keys”");
    expect(await body()).toMatch(/Nothing here\.\s+Anna keeps[^#]*# Boats/);
    await act(() => undoLast());
    expect(await body()).not.toContain(KEY);
  });

  it("opens the page's history at the version before, with Enter", async () => {
    render(<OldHits query="harbour" />);
    const list = await screen.findByRole("grid", { name: "In old versions" });
    list.focus();
    fireEvent.keyDown(list, { key: "End" });
    fireEvent.keyDown(list, { key: "Enter" });
    expect(useWorkspace.getState().place.path).toBe(PATH);
    expect(usePanel.getState().before).toEqual({ path: PATH, commit: "c2" });
  });

  it("shows a page that is gone, and brings it back from the trash", async () => {
    await vault.saveBody(PATH, `${KEY}\n`, (await vault.read(PATH)).hash);
    await vault.trash(PATH);
    hits = [hit({ gone: true })];
    render(<OldHits query="harbour" />);
    fireEvent.click(await screen.findByText(/page is gone/));
    const dialog = await screen.findByRole("dialog", { name: "Harbour" });
    await expect.poll(() => dialog.textContent).toContain(KEY);
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore page" }));
    await expect.poll(toasts).toContain("Brought “Harbour” back from the trash");
    expect((await body()).split(KEY)).toHaveLength(2);
  });

  it("says how far the reading is, and is not there when it is off", async () => {
    vi.spyOn(vault, "oldTextState").mockResolvedValue({ on: true, ready: false, read: 4, total: 10 });
    const { unmount } = render(<OldHits query="harbour" />);
    expect((await screen.findByRole("status")).textContent).toBe("Old versions are read while the app rests: 40 %");
    unmount();
    vi.spyOn(vault, "oldTextState").mockResolvedValue({ on: false, ready: true, read: 0, total: 0 });
    const { container } = render(<OldHits query="harbour" />);
    await act(async () => {});
    expect(container.textContent).toBe("");
  });
});
