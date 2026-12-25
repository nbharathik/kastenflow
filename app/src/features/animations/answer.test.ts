// What the window tells an agent about an animation: a stranger's program is not run, a picture is drawn smaller until it can be sent,
// and what goes wrong is said and never thrown.

import { type CheckResult, writeAnimation } from "@kasten-slides/animation";
import { describe, expect, it, vi } from "vitest";

import { type AnswerDeps, answerCheckJob, type CheckJob } from "./answer";

const text = writeAnimation({ settings: { title: "T" }, code: "play(create(circle()));" });
const job = (more: Partial<CheckJob> = {}): CheckJob => ({ id: "j", text, run: true, step: null, time: null, maxPng: 1000, maxStill: 1000, ...more });
const result: CheckResult = {
  ok: true,
  error: null,
  warnings: [],
  steps: [
    { name: "One", seconds: 1.5 },
    { name: "Two", seconds: 2 },
  ],
  seconds: 3.5,
  controls: [],
  description: "A circle",
  logs: [],
  sheet: null,
  still: { step: 1, time: 2, svg: "<circle/>" },
  settings: null,
};

function deps(over: Partial<AnswerDeps> = {}) {
  const said: { png?: string; error?: string }[] = [];
  const check = vi.fn(async () => result);
  const all: AnswerDeps = {
    client: () => null,
    check,
    moment: async () => "<g/>",
    pixels: async (_svg, side) => new Uint8Array(side),
    inside: async (_svg, _file, width) => new Uint8Array(width),
    answer: async (_id, answer) => said.push(answer),
    ...over,
  };
  return { all, check, told: () => JSON.parse(said[0]!.png!) as Record<string, unknown>, said };
}

describe("looking at an animation for an agent", () => {
  it("draws the still of a program that may not run, and does not run it", async () => {
    const { all, check, told } = deps();
    await answerCheckJob(job({ run: false }), all);
    expect(check).not.toHaveBeenCalled();
    expect(Object.keys(told())).toEqual(["png_base64"]);
    // 1600 and 1280 were too large; 960 bytes fit.
    expect(atob(told().png_base64 as string)).toHaveLength(960);
  });

  it("tells the steps with their times and the still for the file", async () => {
    const { all, told } = deps();
    await answerCheckJob(job(), all);
    expect(told().still).toBe("<circle/>");
    expect(told().settings).toMatchObject({ still: { step: 1, time: 2 }, description: "A circle", steps: [{ name: "One", at: 0 }, { name: "Two", at: 1.5 }] });
  });

  it("draws one moment in full, and leaves out a still that is too large", async () => {
    const moment = vi.fn(async () => "<g/>");
    const { all, told } = deps({ moment });
    await answerCheckJob(job({ step: 1, maxStill: 3 }), all);
    expect(moment).toHaveBeenCalledWith(expect.anything(), {}, { step: 1, time: 2 });
    expect(told().still).toBeUndefined();
    expect(told().png_base64).toBeTruthy();
  });

  it("says why instead of throwing", async () => {
    const { all, said } = deps();
    await answerCheckJob(job({ step: 7 }), all);
    expect(said).toEqual([{ error: "There is no step 8; it has 2" }]);
  });
});
