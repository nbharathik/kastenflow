// Words begun and not sent are there after the app was closed, for their own vault only.

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { setFileRoot } from "../../lib/vault/file-url";
import { useWorkspace } from "./store";
import { carryUnsent, useUnsent } from "./unsent";

vi.mock("../../lib/api", async (original) => ({ ...(await original<object>()), inTauri: () => true }));

beforeEach(() => setFileRoot("/notes"));
afterEach(() => {
  localStorage.clear();
  setFileRoot(null);
});

/** What was in memory goes, as when the app starts again. */
function startAgain(): void {
  useWorkspace.setState({ client: {} as never });
  useWorkspace.setState({ client: {} as never });
}
const written = (key: string) => renderHook(() => useUnsent(key)).result.current[0];
function write(key: string, words: string): void {
  const box = renderHook(() => useUnsent(key));
  act(() => box.result.current[1](words));
  box.unmount();
}

it("has the words back after the app was closed, until they are sent", () => {
  write("capture", "Call the plumber");
  startAgain();
  expect(written("capture")).toBe("Call the plumber");
  write("capture", "");
  startAgain();
  expect(written("capture")).toBe("");
});

it("keeps no half-typed action", () => {
  write("capture", "/jour");
  startAgain();
  expect(written("capture")).toBe("");
});

it("never shows the words of one vault in another, and goes with a vault that was moved", () => {
  write("capture", "Mine");
  startAgain();
  setFileRoot("/other");
  expect(written("capture")).toBe("");
  carryUnsent("/notes", "/moved");
  setFileRoot("/notes");
  expect(written("capture")).toBe("");
  setFileRoot("/moved");
  expect(written("capture")).toBe("Mine");
});
