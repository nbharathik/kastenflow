import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { useShowing } from "../browser/show";
import { GO_KEYS } from "../shortcuts/go-keys";
import { sheetGroups } from "../shortcuts/sheet";
import { keyTitle } from "../shortcuts/store";
import { allCommands } from "../workspace/overlays/commands";
import { usePrefs } from "../workspace/prefs";
import { loadCommands, useGlobalShortcuts } from "../workspace/shortcuts";
import { useWorkspace } from "../workspace/store";
import { CARD_AFTER_MS, CARD_STAYS_MS } from "./go";
import { KeyHints } from "./KeyHints";

const go = vi.fn();
const press = (key: string, more: KeyboardEventInit = {}, on: EventTarget = document.body) => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...more });
  act(() => void on.dispatchEvent(event));
  return event;
};
const card = () => screen.queryByRole("group", { name: "Go to: press a letter" });

function Window({ children }: { children?: React.ReactNode }) {
  useGlobalShortcuts();
  return (
    <>
      {children}
      <KeyHints />
    </>
  );
}

beforeAll(async () => {
  await loadCommands();
  await import("./GoCard");
}, 60_000);
beforeEach(() => {
  localStorage.clear();
  go.mockReset();
  useWorkspace.setState({ ready: true, go });
  usePrefs.setState({ singleKeys: true });
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useShowing.setState({ count: 0 });
});

describe("G, then a letter", () => {
  it("goes to the view, and the view in front never sees the letter", () => {
    const seen = vi.fn();
    window.addEventListener("keydown", seen);
    render(<Window />);
    press("g");
    seen.mockClear();
    expect(press("i").defaultPrevented).toBe(true);
    expect(go).toHaveBeenCalledWith({ view: "inbox" });
    expect(seen).not.toHaveBeenCalled();
    // One letter, one view: the next is the view's own again.
    press("t");
    expect(seen).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledTimes(1);
    window.removeEventListener("keydown", seen);
  });

  it("lists the letters after a moment without one, and takes no focus", async () => {
    render(<Window />);
    press("g");
    act(() => vi.advanceTimersByTime(CARD_AFTER_MS - 1));
    expect(card()).toBeNull();
    await act(async () => vi.advanceTimersByTime(1));
    expect(card()?.textContent).toContain("Tag Database");
    expect(document.activeElement).toBe(document.body);
    press("h");
    expect(card()).toBeNull();
    expect(go).toHaveBeenCalledWith({ view: "home" });
  });

  it("ends with Escape, a click, another key or some seconds", async () => {
    render(<Window />);
    const ends = [() => press("Escape"), () => press("ArrowDown"), () => press("x"), () => act(() => void document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }))), () => act(() => vi.advanceTimersByTime(CARD_STAYS_MS))];
    for (const end of ends) {
      press("g");
      await act(async () => vi.advanceTimersByTime(CARD_AFTER_MS));
      expect(card()).not.toBeNull();
      end();
      expect(card()).toBeNull();
      expect(press("i").defaultPrevented).toBe(false);
    }
    expect(go).not.toHaveBeenCalled();
  });

  it("leaves a shortcut with Ctrl to the shortcut", () => {
    render(<Window />);
    press("g");
    press("Control");
    press("j", { ctrlKey: true });
    expect(go).toHaveBeenCalledTimes(1);
    expect(press("i").defaultPrevented).toBe(false);
  });

  it("is not taken from a text, a dialog, a show, another view or somebody who turned letters off", () => {
    render(
      <Window>
        <input aria-label="Field" />
        <div data-testid="board" onKeyDown={(event) => event.preventDefault()} />
      </Window>,
    );
    const nothing = (on: EventTarget = document.body, more: KeyboardEventInit = {}) => {
      press("g", more, on);
      expect(press("i").defaultPrevented).toBe(false);
    };
    nothing(screen.getByLabelText("Field"));
    nothing(screen.getByTestId("board"));
    nothing(document.body, { ctrlKey: true });
    nothing(document.body, { shiftKey: true });
    useShowing.setState({ count: 1 });
    nothing();
    useShowing.setState({ count: 0 });
    const dialog = document.body.appendChild(document.createElement("div"));
    dialog.setAttribute("aria-modal", "true");
    nothing();
    dialog.remove();
    usePrefs.setState({ singleKeys: false });
    nothing();
    expect(go).not.toHaveBeenCalled();
  });

  it("names commands that are there, in tooltips and on the sheet of keys", () => {
    const ids = allCommands().map((c) => c.id);
    for (const id of Object.values(GO_KEYS)) expect(ids).toContain(id);
    expect(keyTitle("Inbox", "inbox")).toBe("Inbox (G then I)");
    const does = (letters: boolean) => sheetGroups({ view: "home" }, { keymap: {}, overrides: {}, letters, deck: [] }).flatMap((g) => g.sections.flatMap((s) => s.rows.map((r) => r.keys)));
    expect(does(true)).toContain("G then I");
    expect(does(false)).not.toContain("G then I");
    usePrefs.setState({ singleKeys: false });
    expect(keyTitle("Inbox", "inbox")).toBe("Inbox");
  });
});
