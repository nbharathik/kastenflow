// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { MemoryStore } from "../store/store";
import { CaptureScreen } from "./CaptureScreen";
import { AppContext, type App } from "./context";
import { Prefs } from "./prefs";
import { Session } from "./session";
import { Shared } from "./shared";

vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));

it("saves a thought once, however often Save is tapped", async () => {
  const session = new Session({ own: new MemoryStore(), pictures: new MemoryStore(), engine: () => ({}) as never, github: () => ({}) as never });
  let kept: () => void = () => undefined;
  const capture = vi.spyOn(session, "capture").mockImplementation(() => new Promise((resolve) => (kept = () => resolve("inbox/web/x.md"))));
  const prefs = new Prefs(new MemoryStore(), () => undefined);
  const app = { session, prefs, shared: new Shared(new MemoryStore(), prefs), nav: {}, open: "" } as unknown as App;
  render(
    <AppContext.Provider value={app}>
      <CaptureScreen shown />
    </AppContext.Provider>,
  );
  const field = screen.getByRole<HTMLTextAreaElement>("textbox");
  const save = screen.getByRole("button", { name: "Save" });
  fireEvent.change(field, { target: { value: "One thought" } });
  fireEvent.click(save);
  fireEvent.click(save);
  // The third comes when the first is done and the screen is not drawn anew yet.
  await act(async () => {
    kept();
    await Promise.resolve();
    await Promise.resolve();
    fireEvent.click(save);
    await Promise.resolve();
  });
  expect(capture).toHaveBeenCalledTimes(1);
  expect(field.value).toBe("");
  // The same words again are a new thought.
  fireEvent.change(field, { target: { value: "One thought" } });
  fireEvent.click(save);
  expect(capture).toHaveBeenCalledTimes(2);
});

it("puts a line written past midnight on the new day", async () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 24, 23, 59, 50) });
  try {
    const session = new Session({ own: new MemoryStore(), pictures: new MemoryStore(), engine: () => ({}) as never, github: () => ({}) as never });
    const capture = vi.spyOn(session, "capture").mockResolvedValue("inbox/web/x.md");
    const prefs = new Prefs(new MemoryStore(), () => undefined);
    prefs.setDraft({ ...prefs.getDraft(), text: "Still up", journal: true });
    render(
      <AppContext.Provider value={{ session, prefs, shared: new Shared(new MemoryStore(), prefs), nav: {}, open: "" } as unknown as App}>
        <CaptureScreen shown />
      </AppContext.Provider>,
    );
    vi.setSystemTime(new Date(2026, 11, 25, 0, 0, 5));
    await act(async () => fireEvent.click(screen.getAllByRole("button", { name: "Save" }).at(-1)!));
    expect(capture).toHaveBeenCalledWith("Still up", "2026-12-25");
  } finally {
    vi.useRealTimers();
  }
});
