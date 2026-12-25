// Streamed text let out frame by frame: evenly, whole, in order, and at once where nobody watches it come.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FrameQueue, share, TEXT_PACE } from "./stream";
import type { ChatEvent } from "./types";

let frames: (() => void)[] = [];
const frame = () => frames.splice(0).forEach((run) => run());
const text = (words: string, seq: number): ChatEvent => ({ chat: "c", turn: "t", kind: "text", text: words, seq }) as ChatEvent;

beforeEach(() => {
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (run: () => void) => frames.push(run));
  vi.stubGlobal("cancelAnimationFrame", () => (frames = []));
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.motion;
});

function queue() {
  const got: ChatEvent[] = [];
  return { got, words: () => got.map((e) => e.text).join(""), q: new FrameQueue<ChatEvent>((items) => got.push(...items), TEXT_PACE) };
}

describe("the pace of streamed text", () => {
  it("shows a few letters at once, a share of more, and all of an answer far behind", () => {
    expect([10, 24, 25, 600, 9000].map(share)).toEqual([10, 24, 8, 100, 9000]);
  });

  it("lets a large piece out over some frames, whole and in order, numbered only when it is all in", () => {
    const { got, words, q } = queue();
    const long = "abcdefghij".repeat(30);
    q.push(text(long, 7));
    q.push(text("END", 8));
    frame();
    expect(words().length).toBeLessThan(80);
    expect(got.every((e) => e.seq === undefined)).toBe(true);
    for (let i = 0; i < 60; i++) frame();
    expect(words()).toBe(`${long}END`);
    expect(got.flatMap((e) => (e.seq === undefined ? [] : [e.seq]))).toEqual([7, 8]);
  });

  it("does not cut a letter of two halves", () => {
    const { got, words, q } = queue();
    const smiles = "😀".repeat(100);
    q.push(text(`a${smiles}`, 1));
    for (let i = 0; i < 60; i++) frame();
    expect(words()).toBe(`a${smiles}`);
    // Read by letters, a half on its own is one that stands alone.
    expect(got.some((e) => /\p{Surrogate}/u.test(e.text!))).toBe(false);
  });

  it("hands all over at a flush, and with motion off", () => {
    const { words, q } = queue();
    q.push(text("x".repeat(300), 1));
    frame();
    q.flush();
    expect(words()).toHaveLength(300);
    document.documentElement.dataset.motion = "off";
    q.push(text("y".repeat(300), 2));
    frame();
    expect(words()).toHaveLength(600);
  });
});
