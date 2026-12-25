import type { Deck } from "@kasten-slides/wasm";
import { describe, expect, it } from "vitest";

import { plainDeck } from "../render/testing/decks.ts";
import { type PresentMessage, memorySyncPair, readMessage } from "./sync.ts";
import { broadcastSync } from "./wire.ts";

const deck = (): Deck => plainDeck([]).deck;

describe("messages between the two windows", () => {
  it("reads the four kinds and nothing else", () => {
    expect(readMessage({ type: "hello" })).toEqual({ type: "hello" });
    expect(readMessage({ type: "bye" })).toEqual({ type: "bye" });
    expect(readMessage({ type: "screen", target: "swap" })).toEqual({ type: "screen", target: "swap" });
    expect(readMessage({ type: "screen" })).toBeNull();
    expect(readMessage({ type: "screen", target: "" })).toBeNull();
    expect(readMessage({ type: "state", state: { indexh: 2, indexv: 1, indexf: 0, paused: true, overview: false } })).toEqual({ type: "state", state: { indexh: 2, indexv: 1, indexf: 0, paused: true, overview: false } });
    const sent = { type: "deck", deck: deck(), images: { "a.png": "blob:x" }, state: { indexh: 0, indexv: 0 }, since: 5 };
    expect(readMessage(sent)).toMatchObject({ type: "deck", since: 5, images: { "a.png": "blob:x" } });
    for (const other of [null, 3, "state", {}, { type: "run" }, { type: "state" }, { type: "state", state: { indexh: "1", indexv: 0 } }, { type: "deck", deck: {}, images: {}, state: { indexh: 0, indexv: 0 }, since: 1 }, { type: "deck", deck: deck(), images: null, state: { indexh: 0, indexv: 0 }, since: 1 }]) {
      expect(readMessage(other), JSON.stringify(other)).toBeNull();
    }
  });

  it("keeps only the parts of a state it knows", () => {
    const message = readMessage({ type: "state", state: { indexh: 1, indexv: 0, indexf: "x", paused: "yes", extra: 1 } });
    expect(message).toEqual({ type: "state", state: { indexh: 1, indexv: 0 } });
  });

  it("reads a video's word, the laser and the ink", () => {
    expect(readMessage({ type: "media", media: { key: "s/e", action: "play", time: 3 } })).toEqual({ type: "media", media: { key: "s/e", action: "play", time: 3 } });
    expect(readMessage({ type: "media", media: { key: "s/e", action: "jump", time: 3 } })).toBeNull();
    expect(readMessage({ type: "pointer", at: { slide: "s1", x: 0.5, y: 0.5 } })).toEqual({ type: "pointer", at: { slide: "s1", x: 0.5, y: 0.5 } });
    expect(readMessage({ type: "pointer", at: null })).toEqual({ type: "pointer", at: null });
    expect(readMessage({ type: "pointer", at: "here" })).toBeNull();
    expect(readMessage({ type: "pointer" })).toBeNull();
    expect(readMessage({ type: "ink", ink: { op: "clear", slide: "s1" } })).toEqual({ type: "ink", ink: { op: "clear", slide: "s1" } });
    expect(readMessage({ type: "ink", ink: { op: "add", slide: "s1", stroke: { id: "x", tool: "pen", color: "teal", width: 0.01, points: [0, 0] } } })).toBeNull();
    expect(readMessage({ type: "ink" })).toBeNull();
  });

  it("reads an edit of the deck, and refuses one that is not made of slides", () => {
    const patch = { order: ["a"], slides: [{ id: "a", layout: "blank", elements: [] }] };
    expect(readMessage({ type: "edit", since: 4, patch })).toMatchObject({ type: "edit", since: 4, patch: { order: ["a"] } });
    for (const bad of [{ type: "edit", patch }, { type: "edit", since: 4 }, { type: "edit", since: 4, patch: { order: [1], slides: [] } }, { type: "edit", since: 4, patch: { order: [], slides: [3] } }, { type: "edit", since: 4, patch: { ...patch, head: 4 } }, { type: "edit", since: 4, patch: { ...patch, images: null } }]) {
      expect(readMessage(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe("a link between two ends", () => {
  it("passes what one says to the other, and not back", async () => {
    const [a, b] = memorySyncPair();
    const heard: string[] = [];
    const echoed: string[] = [];
    b.subscribe((m) => heard.push(m.type));
    a.subscribe((m) => echoed.push(m.type));
    a.post({ type: "hello" });
    await Promise.resolve();
    expect(heard).toEqual(["hello"]);
    expect(echoed).toEqual([]);
    b.post({ type: "bye" });
    await Promise.resolve();
    expect(echoed).toEqual(["bye"]);
  });

  it("stops listening when asked, and when closed", async () => {
    const [a, b] = memorySyncPair();
    const heard: PresentMessage[] = [];
    const stop = b.subscribe((m) => heard.push(m));
    stop();
    a.post({ type: "hello" });
    await Promise.resolve();
    expect(heard).toEqual([]);
    b.subscribe((m) => heard.push(m));
    b.close();
    a.post({ type: "hello" });
    await Promise.resolve();
    expect(heard).toEqual([]);
  });

  it("drops a message that is not one", async () => {
    const [a, b] = memorySyncPair();
    const heard: PresentMessage[] = [];
    b.subscribe((m) => heard.push(m));
    a.post({ type: "run" } as unknown as PresentMessage);
    await Promise.resolve();
    expect(heard).toEqual([]);
  });
});

describe("windows of one address", () => {
  it("hear each other on a channel of the same name, and not one of another", async () => {
    const one = broadcastSync("talk");
    const two = broadcastSync("talk");
    const other = broadcastSync("elsewhere");
    const heard: string[] = [];
    const strangers: string[] = [];
    two.subscribe((m) => heard.push(m.type));
    other.subscribe((m) => strangers.push(m.type));
    one.post({ type: "hello" });
    await new Promise((done) => setTimeout(done, 50));
    expect(heard).toEqual(["hello"]);
    expect(strangers).toEqual([]);
    for (const end of [one, two, other]) end.close();
  });

  it("end on the same slide when both move in the same instant", async () => {
    const ends = [broadcastSync("clash"), broadcastSync("clash")];
    const at = [0, 0];
    ends.forEach((end, i) => end.subscribe((m) => m.type === "state" && (at[i] = m.state.indexh)));
    const go = (i: number, indexh: number) => {
      at[i] = indexh;
      ends[i]?.post({ type: "state", state: { indexh, indexv: 0 } });
    };
    for (let round = 0; round < 5; round++) {
      go(0, 1 + round);
      go(1, 20 - round);
      await new Promise((done) => setTimeout(done, 20));
      expect(at[0], `round ${round}`).toBe(at[1]);
    }
    for (const end of ends) end.close();
  });

  it("drops what is said after it was closed: a window says goodbye as it goes", () => {
    const end = broadcastSync("talk");
    end.close();
    expect(() => end.post({ type: "bye" })).not.toThrow();
  });
});
