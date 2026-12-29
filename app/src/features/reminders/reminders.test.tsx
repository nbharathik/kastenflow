// A reminder in the window: what its buttons write in the vault, that one
// Undo takes each back, and the question that is asked once.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { fetchPutOff } from "../../lib/later";
import type { TaskRow } from "../../lib/vault/types";
import { Toasts } from "../workspace/overlays/Toasts";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { undoLast } from "../workspace/undo";
import { inAnHour, lookAgain } from "./actions";
import { takeReminders, useReminders } from "./store";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", async (real) => ({ ...(await real<object>()), invoke }));

beforeAll(fetchPutOff);

const PATH = "library/home.md";
const HEAD = "---\ntitle: Home\n---\n";
let vault: MemoryVault;
const body = async () => (await vault.read(PATH)).text.replace(/^---\n[^]*?---\n/, "");
const toasts = () => useWorkspace.getState().toasts.map((t) => t.text);

async function open(text: string): Promise<TaskRow[]> {
  vault = new MemoryVault({ [PATH]: HEAD + text });
  useWorkspace.setState({ toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  return (await vault.noteTasks(PATH)).tasks;
}

/** The app says these are due; the window shows them. */
async function due(rows: TaskRow[]): Promise<void> {
  invoke.mockResolvedValueOnce({ due: rows, ask: false });
  render(<Toasts />);
  await act(takeReminders);
}
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 28, 14, 0, 20) });
  invoke.mockReset();
  useReminders.setState({ due: [], ask: false });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("a reminder", () => {
  it("shows the to-do and its hour, and ticks it", async () => {
    await due(await open("- [ ] Call Anna @2026-12-28 14:00\n"));
    expect(screen.getByRole("group", { name: "Reminder" }).textContent).toContain("Call AnnaDue today at 14:00");
    await press("Done");
    expect(screen.queryByRole("group", { name: "Reminder" })).toBeNull();
    await waitFor(async () => expect(await body()).toBe("- [x] Call Anna @2026-12-28 14:00\n"));
    await act(async () => void (await undoLast()));
    await waitFor(async () => expect(await body()).toBe("- [ ] Call Anna @2026-12-28 14:00\n"));
  });

  it("ticks one that repeats as anywhere else: the next one is written under it", async () => {
    await due(await open("- [ ] Water the plants every day @2026-12-28 14:00\n"));
    await press("Done");
    await waitFor(async () => expect(await body()).toBe("- [x] Water the plants every day @2026-12-28 14:00\n- [ ] Water the plants every day @2026-12-29 14:00\n"));
  });

  it("puts it off by an hour from now, or to tomorrow at its hour, each with one Undo", async () => {
    const line = "- [ ] Call Anna @2026-12-28 13:00 #phone\n";
    for (const [name, after] of [
      ["In an hour", "- [ ] Call Anna @2026-12-28 15:00 #phone\n"],
      ["Tomorrow", "- [ ] Call Anna @2026-12-29 13:00 #phone\n"],
    ] as const) {
      await due(await open(line));
      await press(name);
      await waitFor(async () => expect(await body()).toBe(after));
      await press("Undo");
      await waitFor(async () => expect(await body()).toBe(line));
      cleanup();
    }
  });

  it("counts the hour from now over midnight", () => {
    expect(inAnHour(new Date(2026, 11, 31, 23, 30))).toEqual({ day: "2027-01-01", at: "00:30" });
  });

  it("moves it to a day that is typed, with its hour or another one", async () => {
    for (const [typed, after] of [
      ["2027-01-04 09:30", "- [ ] Call Anna @2027-01-04 09:30\n"],
      ["2027-01-04", "- [ ] Call Anna @2027-01-04 14:00\n"],
    ] as const) {
      await due(await open("- [ ] Call Anna @2026-12-28 14:00\n"));
      await press("Another day");
      const field = screen.getByRole("combobox", { name: "Another day for “Call Anna”" });
      fireEvent.change(field, { target: { value: typed } });
      await act(async () => void fireEvent.keyDown(field, { key: "Enter" }));
      await waitFor(async () => expect(await body()).toBe(after));
      expect(screen.queryByRole("group", { name: "Reminder" })).toBeNull();
      cleanup();
    }
  });

  it("goes when the to-do was ticked elsewhere, and follows one that only moved on its page", async () => {
    const [anna, book] = await open("- [ ] Call Anna @2026-12-28 14:00\n- [ ] Book flights @2026-12-28 14:00\n");
    await due([anna!, book!]);
    expect(screen.getByRole("button", { name: "Show the next reminder, 1 more" })).toBeTruthy();
    const { hash } = await vault.read(PATH);
    await vault.saveBody(PATH, "- [ ] Pack\n- [x] Call Anna @2026-12-28 14:00\n- [ ] Book flights @2026-12-28 14:00\n", hash);
    await act(lookAgain);
    expect(useReminders.getState().due.map((row) => [row.text, row.line])).toEqual([["Book flights @2026-12-28 14:00", 2]]);
  });

  it("lets go of all of them with its close button, and writes nothing", async () => {
    const text = "- [ ] Call Anna @2026-12-28 14:00\n- [ ] Book flights @2026-12-28 14:00\n";
    await due(await open(text));
    await press("Dismiss all reminders");
    expect(useReminders.getState().due).toEqual([]);
    expect(await body()).toBe(text);
  });
});

describe("the question about reminders", () => {
  it.each([
    ["Remind me", true],
    ["Not now", false],
  ])("is answered with “%s” and goes", async (name, reminders) => {
    await open("");
    render(<Toasts />);
    act(() => useReminders.setState({ ask: true }));
    invoke.mockResolvedValueOnce({ remindBefore: 10 });
    await press(name);
    expect(invoke).toHaveBeenCalledWith("set_desktop_prefs", expect.objectContaining({ reminders, notifications: null }));
    expect(screen.queryByRole("group", { name: "Reminders" })).toBeNull();
    expect(toasts()).toEqual(reminders ? ["Reminders of to-dos are on, 10 minutes before"] : []);
  });
});
