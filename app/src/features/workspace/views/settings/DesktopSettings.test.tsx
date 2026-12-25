// Reminders of to-dos in Settings, in the desktop app: off until asked for,
// and each choice is kept by the app.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { DesktopPrefs } from "./desktop";
import { DesktopSettings } from "./DesktopSettings";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", async (real) => ({ ...(await real<object>()), invoke, isTauri: () => true }));

let prefs: DesktopPrefs;
beforeEach(() => {
  prefs = { keepRunning: true, notifications: true, reminders: false, remindBefore: 10, remindNames: false, mac: false };
  invoke.mockImplementation(async (command: string, change: object) => {
    if (command === "capture_shortcut") return { shortcut: "", label: "", wayland: false, command: "" };
    if (command === "set_desktop_prefs") prefs = { ...prefs, ...Object.fromEntries(Object.entries(change).filter(([, value]) => value !== null)) };
    return prefs;
  });
});
afterEach(cleanup);

it("turns reminders on, sets how early they come and lets them name the to-do", async () => {
  await act(async () => void render(<DesktopSettings />));
  const remind = screen.getByRole<HTMLInputElement>("switch", { name: "Remind me of to-dos with an hour" });
  const when = screen.getByRole<HTMLSelectElement>("combobox", { name: "When to remind me" });
  expect([remind.checked, when.disabled, when.value]).toEqual([false, true, "10"]);
  expect([...when.options].map((o) => o.text)).toEqual(["At the time", "5 minutes before", "10 minutes before", "30 minutes before"]);

  await act(async () => void fireEvent.click(remind));
  await act(async () => void fireEvent.change(when, { target: { value: "0" } }));
  await act(async () => void fireEvent.click(screen.getByRole("switch", { name: "Show the to-do's name" })));
  expect(prefs).toEqual({ keepRunning: true, notifications: true, reminders: true, remindBefore: 0, remindNames: true, mac: false });

  await act(async () => void fireEvent.click(screen.getByRole("switch", { name: "Notifications" })));
  expect(screen.getByText("Nothing is shown while Notifications are off")).toBeTruthy();
});
