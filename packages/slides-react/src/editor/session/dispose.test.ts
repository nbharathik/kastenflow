// Closing a deck frees what it held: the engine's WebAssembly memory, and everything that follows the session from outside.

import { describe, expect, it, vi } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { lintOf } from "../lint/service.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "./session.ts";

describe("disposing a session", () => {
  it("frees the deck engine once and stops its lint service, however often it is asked", async () => {
    const engine = await newDeck("Talk");
    const freed = vi.spyOn(engine, "dispose");
    const session = new EditorSession(engine, new MemoryHost(), { saveDelay: 60_000 });
    const lint = lintOf(session);
    const stopped = vi.spyOn(lint, "dispose");
    expect(lintOf(session)).toBe(lint);

    await session.dispose();
    await session.dispose();

    expect(freed).toHaveBeenCalledTimes(1);
    expect(stopped).toHaveBeenCalledTimes(1);
  });

  it("writes what was unsaved before it frees the engine", async () => {
    const engine = await newDeck("Talk");
    const host = new MemoryHost();
    const saved = vi.spyOn(host, "save");
    const session = new EditorSession(engine, host, { saveDelay: 60_000 });
    session.slides.add({ layout: "blank" });
    const order: string[] = [];
    saved.mockImplementation(async () => {
      order.push("save");
      return { status: "saved" as const };
    });
    vi.spyOn(engine, "dispose").mockImplementation(() => void order.push("free"));
    await session.dispose();
    expect(order).toEqual(["save", "free"]);
  });

  it("frees the engine that was replaced when a changed file is loaded, and the new one when it ends", async () => {
    const first = await newDeck("Talk");
    const session = new EditorSession(first, new MemoryHost(), { saveDelay: 60_000 });
    const freedFirst = vi.spyOn(first, "dispose");
    const other = await newDeck("Other");
    session.load(other.save());
    expect(freedFirst).toHaveBeenCalledTimes(1);
    await session.dispose();
    expect(freedFirst).toHaveBeenCalledTimes(1);
  });
});
