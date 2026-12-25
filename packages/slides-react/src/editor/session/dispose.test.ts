// Closing a deck frees what it held: the engine's WebAssembly memory, and everything that follows the session from outside.

import { describe, expect, it, vi } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { image } from "../factory.ts";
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

  it("lets an export that is still reading pictures end first", async () => {
    const engine = await newDeck("Talk");
    const host = new MemoryHost();
    let answer!: () => void;
    const slow = new Promise<undefined>((resolve) => (answer = () => resolve(undefined)));
    host.readImage = () => slow;
    engine.apply("add_elements", { slide: engine.deck.slides[0]!.id, elements: [image("assets/plot.png", { x: 0, y: 0, w: 100, h: 100 })] });
    const freed = vi.spyOn(engine, "dispose");
    const session = new EditorSession(engine, host, { saveDelay: 60_000 });
    const file = session.exports.pptx();
    const ended = session.dispose();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(freed).not.toHaveBeenCalled();
    answer();
    expect((await file).file.bytes.length).toBeGreaterThan(0);
    await ended;
    expect(freed).toHaveBeenCalledTimes(1);
  });

  it("says nothing about a change that comes after the deck was closed", async () => {
    const told: string[] = [];
    const session = new EditorSession(await newDeck("Talk"), new MemoryHost(), { saveDelay: 60_000, onError: (message) => told.push(message) });
    await session.dispose();
    expect(session.run(() => session.core.save())).toBeUndefined();
    expect(told).toEqual([]);
  });

  it("keeps its one engine when a changed file is loaded, and frees it once when it ends", async () => {
    const engine = await newDeck("Talk");
    const session = new EditorSession(engine, new MemoryHost(), { saveDelay: 60_000 });
    const freed = vi.spyOn(engine, "dispose");
    const other = await newDeck("Other");
    expect(session.load(other.save())).toBe(true);
    expect(session.core).toBe(engine);
    expect(session.deck.title).toBe("Other");
    expect(freed).not.toHaveBeenCalled();
    await session.dispose();
    expect(freed).toHaveBeenCalledTimes(1);
  });
});
