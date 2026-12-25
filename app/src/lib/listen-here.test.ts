import { listen } from "@tauri-apps/api/event";
import { afterEach, expect, it, vi } from "vitest";
import { listenHere } from "./listen-here";

vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));

const world = window as unknown as Record<string, unknown>;
afterEach(() => {
  delete world["__TAURI_INTERNALS__"];
  vi.clearAllMocks();
});

it("hears only what is said to its own window", async () => {
  world["__TAURI_INTERNALS__"] = { metadata: { currentWindow: { label: "page-2" } } };
  const heard = vi.fn();
  await listenHere("kasten://page-closing", heard);
  expect(listen).toHaveBeenCalledWith("kasten://page-closing", heard, { target: "page-2" });
});

it("hears everything where no window has a name", async () => {
  const heard = vi.fn();
  await listenHere("vault-changed", heard);
  expect(listen).toHaveBeenCalledWith("vault-changed", heard);
});
