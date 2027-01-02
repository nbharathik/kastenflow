import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const example = vi.hoisted(() => ({ open: false }));
vi.mock("../../lib/example", async (original) => ({ ...(await original<object>()), exampleOpen: () => example.open }));

import { MenuItems } from "../../shell/MenuRows";
import { IconButton } from "../../ui/Button";
import { Kbd } from "../../ui/Kbd";
import { useShowing } from "../browser/show";
import { keyTitle } from "../shortcuts/store";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { commandAt, HINTS_KEY, keyUsed, SAY_AFTER_MS, TIMES, watchMouse } from "./mouse-count";

const toast = vi.fn();
let stop: () => void;

const button = (name: string) => screen.getByRole("button", { name });
async function click(name: string, times = 1): Promise<void> {
  for (let i = 0; i < times; i++) fireEvent.click(button(name), { detail: 1 });
  await act(async () => vi.advanceTimersByTimeAsync(SAY_AFTER_MS));
}
const kept = () => JSON.parse(localStorage.getItem(HINTS_KEY) ?? "null") as { counts: Record<string, number>; day: number } | null;

beforeAll(() => import("../shortcuts/catalog"), 60_000);
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 0, 31, 12) });
  localStorage.clear();
  example.open = false;
  toast.mockReset();
  useWorkspace.setState({ toast });
  usePrefs.setState({ keyTips: true, singleKeys: true });
  render(
    <>
      <IconButton icon="compose" label="New page" title={keyTitle("New page", "new-page")} />
      <IconButton icon="inbox" label="Inbox" title={keyTitle("Inbox", "inbox")} />
      <IconButton icon="close" label="No key" />
      <button type="button" aria-label="Find">
        Search <Kbd keys="Ctrl+K" />
      </button>
      <input aria-label="Field" />
      <MenuItems items={[{ label: "Settings", command: "settings", onSelect: () => {} }]} onPick={() => {}} />
    </>,
  );
  stop = watchMouse();
});
afterEach(() => {
  stop();
  cleanup();
  vi.useRealTimers();
  useShowing.setState({ count: 0 });
});

describe("Something done with the mouse again and again", () => {
  it("is known by the key it shows: in its tooltip, on it, or in a menu", () => {
    expect(commandAt(button("New page"))).toBe("new-page");
    expect(commandAt(button("Inbox"))).toBe("inbox");
    expect(commandAt(button("Find"))).toBe("palette");
    expect(commandAt(screen.getByRole("menuitem"))).toBe("settings");
    expect(commandAt(button("No key"))).toBeNull();
    // As it is while the pointer is on it: its title is kept beside an empty one.
    const compose = button("New page");
    compose.dataset.tipTitle = compose.title;
    compose.title = "";
    expect(commandAt(compose)).toBe("new-page");
  });

  it("has its key named the fifth time, once ever", async () => {
    await click("New page", TIMES - 1);
    expect(toast).not.toHaveBeenCalled();
    await click("New page");
    expect(toast.mock.calls).toEqual([["“New page” has a key: Ctrl+Shift+N"]]);
    vi.setSystemTime(new Date(2026, 1, 3, 12));
    await click("New page", 9);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(kept()).toEqual({ counts: { "new-page": -1 }, day: 20260131 });
  });

  it("names one key a day, whatever is done", async () => {
    await click("New page", TIMES);
    await click("Inbox", TIMES + 2);
    expect(toast).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date(2026, 1, 1, 9));
    await click("Inbox");
    expect(toast).toHaveBeenLastCalledWith("“Inbox” has a key: G then I");
  });

  it("begins again once its key was used, and does not count the keyboard", async () => {
    await click("New page", TIMES - 1);
    keyUsed("new-page");
    await click("New page", TIMES - 1);
    fireEvent.click(button("New page"), { detail: 0 });
    fireEvent.click(button("New page"), { detail: 2 });
    await act(async () => vi.advanceTimersByTimeAsync(SAY_AFTER_MS));
    expect(toast).not.toHaveBeenCalled();
  });

  it("waits for another time while somebody writes, presents or has a dialog open", async () => {
    await click("New page", TIMES - 1);
    fireEvent.keyDown(screen.getByLabelText("Field"), { key: "a" });
    await click("New page");
    await act(async () => vi.advanceTimersByTimeAsync(10_000));
    useShowing.setState({ count: 1 });
    await click("New page");
    useShowing.setState({ count: 0 });
    const dialog = document.body.appendChild(document.createElement("div"));
    dialog.setAttribute("aria-modal", "true");
    await click("New page");
    dialog.remove();
    expect(toast).not.toHaveBeenCalled();
    await click("New page");
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it("is not counted once turned off, nor in the example", async () => {
    usePrefs.setState({ keyTips: false });
    await click("New page", TIMES);
    usePrefs.setState({ keyTips: true });
    example.open = true;
    await click("New page", TIMES);
    expect(toast).not.toHaveBeenCalled();
    expect(kept()).toBeNull();
  });
});
