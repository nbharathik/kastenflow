import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { setFileRoot } from "./vault/file-url";
import { carryDrafts, useDraft } from "./use-draft";

vi.mock("./api", async (original) => ({ ...(await original<object>()), inTauri: () => true }));

beforeEach(() => setFileRoot("/notes"));
afterEach(() => {
  localStorage.clear();
  setFileRoot(null);
});

it("has the words back after the app was closed, until they are sent", () => {
  const first = renderHook(() => useDraft("quick-note"));
  act(() => first.result.current[1]("Call the plumber"));
  first.unmount();

  const again = renderHook(() => useDraft("quick-note"));
  expect(again.result.current[0]).toBe("Call the plumber");
  act(() => again.result.current[1](""));
  again.unmount();
  expect(renderHook(() => useDraft("quick-note")).result.current[0]).toBe("");
});

it("never shows the words of one vault or page in another", () => {
  const box = renderHook(({ page }) => useDraft(`comment:${page}`), { initialProps: { page: "a.md" } });
  act(() => box.result.current[1]("About A"));
  const late = box.result.current[1];
  box.rerender({ page: "b.md" });
  expect(box.result.current[0]).toBe("");
  // The comment on A was saved only now.
  act(() => late(""));
  act(() => box.result.current[1]("About B"));
  box.rerender({ page: "a.md" });
  expect(box.result.current[0]).toBe("");

  setFileRoot("/other");
  expect(renderHook(() => useDraft("comment:b.md")).result.current[0]).toBe("");
});

it("counts what is set after the box is gone: the note was kept as its page opened", () => {
  const box = renderHook(() => useDraft("quick-note"));
  act(() => box.result.current[1]("A thought"));
  const set = box.result.current[1];
  box.unmount();
  set((now) => (now === "A thought" ? "" : now));
  expect(renderHook(() => useDraft("quick-note")).result.current[0]).toBe("");
});

it("goes with a vault whose folder was moved, and leaves nothing where it was", () => {
  const box = renderHook(() => useDraft("home"));
  act(() => box.result.current[1]("Mine"));
  carryDrafts("/notes", "/moved");
  expect(renderHook(() => useDraft("home")).result.current[0]).toBe("");
  setFileRoot("/moved");
  expect(renderHook(() => useDraft("home")).result.current[0]).toBe("Mine");
});
