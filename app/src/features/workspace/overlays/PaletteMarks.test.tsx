// `+` in the palette keeps a thought and `>` lists commands alone. What was
// typed is let go only once it is kept.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Captured } from "../../../capture/save";
import { useShell } from "../../../lib/store";
import { keepThought } from "../keep-thought";
import { MemoryVault } from "../preview/memory-vault";
import { derive } from "../store-layout";
import { useWorkspace } from "../store";
import { initialLayout } from "../tabs";
import { Palette } from "./Palette";

vi.mock("../keep-thought", () => ({
  keepThought: vi.fn(),
  readingNow: () => ({ now: new Date(2026, 11, 25, 9, 0), weekStart: 1, projects: [{ slug: "kiln", title: "Kiln" }] }),
}));
const keep = vi.mocked(keepThought);
const KEPT: Captured = { path: "inbox/a.md", title: "Glaze looks blue", place: "Inbox" };

beforeEach(async () => {
  localStorage.clear();
  keep.mockReset().mockResolvedValue(KEPT);
  const vault = new MemoryVault({ "library/theme.md": "---\ntitle: Theme ideas\n---\nColours.\n" });
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], recent: [], toasts: [] });
  useShell.setState({ paletteOpen: true, paletteQuery: "" });
});
afterEach(cleanup);

const input = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Search" });
const type = (value: string) => fireEvent.change(input(), { target: { value } });
const enter = (keys = {}) => act(async () => void fireEvent.keyDown(input(), { key: "Enter", ...keys }));
const options = () => screen.getAllByRole("option").map((o) => o.textContent);
const isOpen = () => useShell.getState().paletteOpen;

describe("+ in the palette", () => {
  it("shows two rows with what was understood", () => {
    render(<Palette />);
    type("+ Call Ana tomorrow 14:00 #work >kiln");
    const [note, todo, ...more] = options();
    expect(more).toEqual([]);
    expect(note).toMatch(/^Keep in “Kiln”.*To-do · Tomorrow 14:00 · Kiln · #work/i);
    expect(todo).toMatch(/^Add a to-do.*Tomorrow 14:00/i);
    type("+ Glaze looks blue");
    expect(options()[0]).toContain("Keep in the Inbox");
    expect(options()[1]).toContain("in today's journal");
  });

  it("keeps the words on Enter, closes, and remembers no search", async () => {
    render(<Palette />);
    type("+ Glaze looks blue");
    await enter();
    expect(keep).toHaveBeenCalledExactlyOnceWith("Glaze looks blue", { open: false });
    expect(isOpen()).toBe(false);
    expect(localStorage.getItem("kasten.palette.searches")).toBeNull();
  });

  it("adds a to-do from the second row, and opens it with Ctrl", async () => {
    render(<Palette />);
    type("+Buy clay");
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    await enter({ ctrlKey: true });
    expect(keep).toHaveBeenCalledExactlyOnceWith("Buy clay", { todo: true, open: true });
  });

  it("does nothing on Enter while no words follow it", async () => {
    render(<Palette />);
    type("+ ");
    expect(options()).toHaveLength(2);
    await enter();
    expect(keep).not.toHaveBeenCalled();
    expect(isOpen()).toBe(true);
  });

  it("keeps the words in the field when saving fails, to try again", async () => {
    keep.mockResolvedValueOnce(null);
    render(<Palette />);
    type("+ Glaze looks blue");
    await enter();
    expect(isOpen()).toBe(true);
    expect(input().value).toBe("+ Glaze looks blue");
    await enter();
    expect(keep).toHaveBeenCalledTimes(2);
    expect(isOpen()).toBe(false);
  });

  it("saves once when Enter is held, and not while a word is being composed", async () => {
    let done!: (kept: Captured) => void;
    keep.mockReturnValue(new Promise((resolve) => (done = resolve)));
    render(<Palette />);
    type("+ Glaze");
    await enter({ isComposing: true });
    expect(keep).not.toHaveBeenCalled();
    await enter();
    await enter();
    expect(keep).toHaveBeenCalledTimes(1);
    // Words typed meanwhile are not lost with the palette.
    type("+ Glaze looks blue");
    await act(async () => done(KEPT));
    expect(isOpen()).toBe(true);
  });
});

describe("a thought kept for real", () => {
  it("lies in the Inbox, with the focus back and the page where it was", async () => {
    const { keepThought: real } = await vi.importActual<typeof import("../keep-thought")>("../keep-thought");
    keep.mockImplementation(real);
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const { rerender } = render(<Palette />);
    const { place } = useWorkspace.getState();
    type("+ Glaze looks blue");
    await enter();
    await waitFor(() => expect(isOpen()).toBe(false));
    rerender(<></>);
    const kept = (await useWorkspace.getState().client!.list()).filter((n) => n.path.startsWith("inbox/"));
    expect(kept).toHaveLength(1);
    expect(useWorkspace.getState().place).toEqual(place);
    expect(document.activeElement).toBe(opener);
    expect(useWorkspace.getState().toasts).toHaveLength(1);
    opener.remove();
  });
});

describe("> in the palette", () => {
  it("lists only commands, which the words after it filter", () => {
    render(<Palette />);
    type(">");
    const all = options().length;
    expect(all).toBeGreaterThan(6);
    expect(options().join()).not.toContain("Theme ideas");
    type("> theme");
    expect(options().length).toBeLessThan(all);
    expect(options()[0]).toContain("Switch light / dark");
    expect(options().join()).not.toMatch(/Theme ideas|Search everything for|New page “/);
  });
});
