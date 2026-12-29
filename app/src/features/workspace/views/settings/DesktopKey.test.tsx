// Settings → Quick note and notifications: the key for every app says when it cannot work, and what to do then.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../lib/api", async (original) => ({ ...(await original<typeof import("../../../../lib/api")>()), inTauri: () => true }));
vi.mock("./desktop", async (original) => ({
  ...(await original<typeof import("./desktop")>()),
  desktopPrefs: vi.fn(async () => ({ keepRunning: true, notifications: true, reminders: false, remindBefore: 10, remindNames: false, mac: false })),
  setDesktopPrefs: vi.fn(async () => ({ keepRunning: true, notifications: false, reminders: false, remindBefore: 10, remindNames: false, mac: false })),
  captureShortcut: vi.fn(),
  setCaptureShortcut: vi.fn(),
}));

import { captureShortcut, setCaptureShortcut, setDesktopPrefs, type CaptureShortcut } from "./desktop";
import { DesktopSettings } from "./DesktopSettings";

const USUAL: CaptureShortcut = { shortcut: "CmdOrCtrl+Shift+Space", label: "Ctrl+Shift+Space", taken: false, wayland: false, command: '"kasten-app" --capture' };

beforeEach(() => vi.mocked(captureShortcut).mockResolvedValue(USUAL));
afterEach(cleanup);

describe("Settings → Quick note and notifications", () => {
  it("says when another app has the key, until a free one is chosen", async () => {
    vi.mocked(captureShortcut).mockResolvedValue({ ...USUAL, taken: true });
    vi.mocked(setCaptureShortcut).mockResolvedValue({ ...USUAL, shortcut: "Alt+KeyN", label: "Alt+N" });
    render(<DesktopSettings />);
    expect(await screen.findByText(/has Ctrl\+Shift\+Space, so it does nothing here/)).toBeTruthy();
    const button = screen.getByRole("button", { name: /Change the quick note shortcut/ });
    fireEvent.click(button);
    await act(async () => void fireEvent.keyDown(button, { code: "KeyN", altKey: true }));
    expect(setCaptureShortcut).toHaveBeenCalledWith("Alt+KeyN");
    expect(button.textContent).toBe("Alt+N");
    expect(screen.queryByText(/does nothing here/)).toBeNull();
  });

  it("shows the command to bind where no app may take a key", async () => {
    vi.mocked(captureShortcut).mockResolvedValue({ ...USUAL, wayland: true });
    render(<DesktopSettings />);
    expect(await screen.findByText('"kasten-app" --capture')).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Change the quick note shortcut/ })).toBeNull();
  });

  it("turns notifications off", async () => {
    render(<DesktopSettings />);
    const notices = (await screen.findByRole("switch", { name: /otif/ })) as HTMLInputElement;
    await act(async () => void fireEvent.click(notices));
    expect(setDesktopPrefs).toHaveBeenCalledWith({ notifications: false });
    expect(notices.checked).toBe(false);
  });
});
