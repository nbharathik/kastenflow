import type { AnimationFile } from "@kasten-slides/animation/file";
import { describe, expect, it } from "vitest";

import type { Picture } from "../../animation/use.ts";
import { createAnimationLink, readAnimationWord } from "./channel.ts";
import { arrival, click } from "./moments.ts";

const picture = (animation: object): Picture => ({ type: "image", id: "a", src: "story.animation.svg", x: 0, y: 0, w: 10, h: 10, animation }) as unknown as Picture;
const file = { settings: { title: "Story", steps: [{ name: "One", seconds: 1 }, { name: "Two", seconds: 2, auto: true }, { name: "Three", seconds: 3 }] } } as unknown as AnimationFile;
const plain = { endless: false, calm: false };

describe("an animation on its slide", () => {
  const story = picture({ steps: [0, 1] });

  it("begins when its slide comes, plays the next step on Next and stands at the end of the one before on Back", () => {
    expect(arrival(story, file, 0, plain)).toEqual({ step: 0, time: 0, end: false, play: true });
    expect(click(story, file, 0, 1, plain)).toEqual({ step: 1, time: 0, end: false, play: true });
    expect(click(story, file, 1, 0, plain)).toEqual({ step: 0, time: 1, end: true, play: false });
    // A click past its last step is the slide's own.
    expect(click(story, file, 1, 2, plain)).toBeNull();
  });

  it("stands at its end when the slide is come back to, with what runs on by itself", () => {
    expect(arrival(story, file, 1, plain)).toEqual({ step: 2, time: 3, end: true, play: false });
  });

  it("waits for its click, and goes back to waiting", () => {
    const later = picture({ start: "click" });
    expect(arrival(later, file, 0, plain)).toMatchObject({ step: 0, play: false });
    expect(click(later, file, 0, 1, plain)).toMatchObject({ step: 0, time: 0, play: true });
    expect(click(later, file, 1, 0, plain)).toMatchObject({ step: 0, time: 0, play: false });
  });

  it("shows the ends of its steps where motion is not wanted", () => {
    expect(arrival(story, file, 0, { endless: false, calm: true })).toMatchObject({ step: 0, end: true, play: false });
    expect(click(story, file, 0, 1, { endless: false, calm: true })).toMatchObject({ step: 2, end: true, play: false });
  });
});

describe("the link of the animations", () => {
  it("gives the presenter's window the show's file, once, and null for one that cannot be opened", async () => {
    let opened = 0;
    const host = { open: async (path: string) => (opened++, path === "a" ? { text: "x", inputs: {}, known: true, hash: "h" } : Promise.reject(new Error("gone"))), allow: async () => {} };
    const show = createAnimationLink({ leads: true, host, post: (word) => window.receive(readAnimationWord(structuredClone(word))!) });
    const window: ReturnType<typeof createAnimationLink> = createAnimationLink({ leads: false, post: (word) => show.receive(readAnimationWord(structuredClone(word))!) });
    expect((await window.channel.open("a"))?.text).toBe("x");
    await window.channel.open("a");
    expect(opened).toBe(1);
    expect(await window.channel.open("b")).toBeNull();
  });

  it("reads only words that are whole", () => {
    expect(readAnimationWord({ kind: "play", key: "s/e" })).toEqual({ kind: "play", key: "s/e" });
    for (const bad of [null, {}, { kind: "play" }, { kind: "told", key: "k", step: -1, told: {} }, { kind: "stands", key: "k", step: 0, stand: { at: { step: 1 } } }, { kind: "eval", key: "k" }]) expect(readAnimationWord(bad)).toBeNull();
  });
});
