// Closing the desktop window: the app says it is about to, and hears back only
// once what waits is written, the chats too.

import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const heard = vi.hoisted(() => ({ steps: [] as string[], closing: null as (() => Promise<void>) | null }));
vi.mock("../../../lib/api", async (original) => ({ ...(await original<object>()), inTauri: () => true }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: async (name: string, run: () => Promise<void>) => {
    if (name === "kasten://closing") heard.closing = run;
    return () => {};
  },
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async (command: string) => void heard.steps.push(command) }));

import { useWritesOnClose } from "./close-writes";
import { registerLastWrite, registerWriter } from "./open-page";

function Window() {
  useWritesOnClose();
  return null;
}

let forget: (() => void)[] = [];
beforeEach(() => {
  heard.steps = [];
  heard.closing = null;
});
afterEach(() => {
  for (const run of forget) run();
  forget = [];
  cleanup();
});

const slow = (name: string) => async () => {
  await new Promise((done) => setTimeout(done, 20));
  heard.steps.push(name);
};

/** An editor with edits waiting until `flush` has written them. */
function editor(flush: () => Promise<void>): () => void {
  let waiting = true;
  return registerWriter({ file: () => ({ path: "library/page.md", title: "Page" }), flush: () => flush().then(() => void (waiting = false)), unsaved: () => waiting });
}

it("answers once the pages and what else waits are written", async () => {
  forget = [editor(slow("page")), registerLastWrite(slow("chat"))];
  render(<Window />);
  await vi.waitFor(() => expect(heard.closing).not.toBeNull());
  await heard.closing!();
  expect(heard.steps).toEqual(["page", "chat", "pages_written"]);
});

it("waits for the rest when one of them fails", async () => {
  forget = [editor(() => Promise.reject(new Error("disk full"))), registerLastWrite(slow("chat"))];
  render(<Window />);
  await vi.waitFor(() => expect(heard.closing).not.toBeNull());
  await heard.closing!();
  expect(heard.steps).toEqual(["chat", "pages_written"]);
});
