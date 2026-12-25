import { afterEach, expect, it, vi } from "vitest";

const listen = vi.hoisted(() => vi.fn(async () => () => {}));
vi.mock("@tauri-apps/api/event", () => ({ listen }));

import { hear } from "./hear";

const internals = globalThis as { __TAURI_INTERNALS__?: unknown };
afterEach(() => {
  delete internals.__TAURI_INTERNALS__;
  listen.mockClear();
});

it("hears what is sent to its own window, not what another one is asked to do", async () => {
  const run = () => {};
  internals.__TAURI_INTERNALS__ = { metadata: { currentWebview: { label: "page-2" } } };
  await hear("kasten://page-closing", run);
  expect(listen).toHaveBeenCalledWith("kasten://page-closing", run, { target: "page-2" });
});

it("hears everything where the window has no name", async () => {
  const run = () => {};
  await hear("vault-changed", run);
  expect(listen).toHaveBeenCalledWith("vault-changed", run);
});
