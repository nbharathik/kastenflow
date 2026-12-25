// Ctrl+K before the palette's code is there: what is typed is not lost.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useShell } from "../../../lib/store";

/** The palette's code comes when a test says so. */
let come: () => void;
beforeEach(() => {
  vi.resetModules();
  const there = new Promise<void>((resolve) => (come = resolve));
  vi.doMock("./Palette", async () => {
    await there;
    return { Palette: () => <input autoFocus aria-label="The palette" defaultValue={useShell.getState().paletteQuery} /> };
  });
  vi.doMock("../../../lib/store", () => ({ useShell }));
  useShell.setState({ paletteOpen: true, paletteQuery: "" });
});
afterEach(() => {
  cleanup();
  vi.doUnmock("./Palette");
  vi.doUnmock("../../../lib/store");
});

async function open(): Promise<HTMLInputElement> {
  const { PaletteNow } = await import("./PaletteNow");
  render(<PaletteNow />);
  return screen.getByLabelText<HTMLInputElement>("Search");
}

it("has the focus in the moment it opens, and hands its words over", async () => {
  const field = await open();
  expect(document.activeElement).toBe(field);
  fireEvent.change(field, { target: { value: "lay" } });
  await act(async () => come());
  const palette = await screen.findByLabelText<HTMLInputElement>("The palette");
  expect(palette.value).toBe("lay");
  expect(document.activeElement).toBe(palette);
});

it("lets a word that is being composed be finished first", async () => {
  const field = await open();
  fireEvent.compositionStart(field);
  await act(async () => come());
  await act(async () => void (await import("./Palette")));
  expect(document.activeElement).toBe(field);
  field.value = "日本";
  fireEvent.compositionEnd(field);
  expect((await screen.findByLabelText<HTMLInputElement>("The palette")).value).toBe("日本");
});
