// The room is worked out from the size the editor has on the page, and again when that changes.

import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { audit, installAuditEnvironment } from "../focus/audit-kit.tsx";
import { filmstripShown, notesShown } from "./room.ts";

const size = { width: 1366, height: 640 };
beforeAll(installAuditEnvironment);
beforeEach(() => {
  localStorage.clear();
  Object.assign(size, { width: 1366, height: 640 });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => size.width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => size.height);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Another size, and something that has it looked at again (jsdom does not tell of sizes). */
const resize = (ui: Awaited<ReturnType<typeof audit>>["ui"], width: number, height: number) => {
  Object.assign(size, { width, height });
  act(() => ui.toggleSnap());
};

describe("an editor whose window changes size", () => {
  it("folds the notes in a low one and opens them again after", async () => {
    const { ui, stage } = await audit();
    act(() => ui.toggleNotes());
    act(() => stage().focus());
    resize(ui, 683, 304);
    expect(notesShown(ui.state)).toBe(false);
    resize(ui, 1366, 640);
    expect(notesShown(ui.state)).toBe(true);
  });

  it("leaves notes that are being written in, until they are folded", async () => {
    const { ui } = await audit();
    act(() => ui.toggleNotes());
    const box = screen.getByRole("textbox", { name: "Speaker notes for this slide" });
    expect(document.activeElement).toBe(box);
    resize(ui, 683, 304);
    expect(notesShown(ui.state)).toBe(true);
    expect(document.activeElement).toBe(box);
    act(() => ui.toggleNotes());
    expect(notesShown(ui.state)).toBe(false);
  });

  it("has an edge that brings back the filmstrip a panel took the place of", async () => {
    const { ui } = await audit();
    resize(ui, 683, 640);
    act(() => ui.openPanel("format"));
    expect(screen.queryByRole("listbox", { name: "Slides" })).toBeNull();
    act(() => screen.getByRole("button", { name: "Show the slides" }).click());
    expect(ui.state.panel).toBeNull();
    expect(screen.getByRole("listbox", { name: "Slides" })).toBeTruthy();
  });

  it("shows the filmstrip when it is asked for even with no room, until something else is", async () => {
    const { ui } = await audit();
    resize(ui, 480, 640);
    expect(filmstripShown(ui.state)).toBe(false);
    act(() => ui.toggleFilmstrip());
    expect(filmstripShown(ui.state)).toBe(true);
    act(() => ui.openDock("ai"));
    expect(ui.state).toMatchObject({ dock: "ai" });
    expect(filmstripShown(ui.state)).toBe(false);
  });
});
