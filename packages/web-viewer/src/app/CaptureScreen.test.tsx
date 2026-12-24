// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { MemoryStore } from "../store/store";
import { CaptureScreen } from "./CaptureScreen";
import { AppContext, type App } from "./context";
import { Prefs } from "./prefs";
import { Session } from "./session";

vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));

it("saves a thought once, however often Save is tapped", async () => {
  const session = new Session({ own: new MemoryStore(), pictures: new MemoryStore(), engine: () => ({}) as never, github: () => ({}) as never });
  let kept: () => void = () => undefined;
  const capture = vi.spyOn(session, "capture").mockImplementation(() => new Promise((resolve) => (kept = () => resolve("inbox/web/x.md"))));
  const app = { session, prefs: new Prefs(new MemoryStore(), () => undefined), nav: {}, open: "" } as unknown as App;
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
