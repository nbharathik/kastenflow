// What the window tells the app of an animation an agent wrote: whether it runs, in words, and what the file and the agent need of it.

import type { AnimationFile, CheckResult } from "@kasten-slides/animation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { type Checker, type CheckJob, answerCheck, check } from "./check-for-agents";

const answerApp = vi.hoisted(() => vi.fn(async (_id: string, _answer: { text: string } | { error: string }) => undefined as unknown));
vi.mock("../slides/generator/backend", () => ({ answerApp }));

const JOB: CheckJob = { id: "one", text: "<svg/>", inputs: [{ name: "sales", text: "a,b" }], timeoutMs: 1000, maxStill: 100, maxSheet: 100, maxSide: 4000 };
const FILE = { width: 960, height: 540, code: "", settings: {} } as unknown as AnimationFile;
const SETTINGS = { still: { of: "a1", step: 0, time: 1 }, steps: [{ name: "Fall", at: 0, seconds: 2 }] };
const RUNS = { ok: false, error: null, warnings: [{ message: "Small", line: 1 }], still: { step: 0, time: 1, svg: "<g/>" }, settings: SETTINGS, sheet: new Blob(["sheet"]) } as unknown as CheckResult;

const checker = (over: Partial<Checker> = {}): Checker => ({
  read: () => FILE,
  check: vi.fn(async () => RUNS),
  say: (result) => (result.error ? "It does not run. line 3" : "It runs."),
  png: async () => new Blob(["png"]),
  smaller: async (sheet) => sheet,
  ...over,
});

beforeEach(() => vi.clearAllMocks());

describe("checking an animation for an agent", () => {
  it("gives one that runs its still, its steps and the sheet, warnings or not", async () => {
    const kit = checker();
    expect(await check(JOB, kit)).toEqual({ ok: true, words: "It runs.", still: "<g/>", settings: SETTINGS, sheet_png_base64: btoa("sheet") });
    expect(kit.check).toHaveBeenCalledWith(FILE, expect.objectContaining({ inputs: { sales: "a,b" } }));
  });

  it("says in words why one does not run, and gives nothing to keep", async () => {
    const broken = { ...RUNS, error: { kind: "program", message: "x", line: 3 }, still: null, settings: null } as unknown as CheckResult;
    expect(await check(JOB, checker({ check: async () => broken }))).toEqual({ ok: false, words: "It does not run. line 3" });
  });

  it("draws a sheet smaller until it can be sent, and leaves out one that never can", async () => {
    const scales: number[] = [];
    const shrink = (enough: number) => async (_: Blob, scale: number) => (scales.push(scale), new Blob(["x".repeat(scale < enough ? 10 : 500)]));
    expect((await check(JOB, checker({ smaller: shrink(0.6) }))).sheet_png_base64).toBe(btoa("x".repeat(10)));
    expect(scales).toHaveLength(3);
    expect(await check(JOB, checker({ smaller: shrink(0) }))).not.toHaveProperty("sheet_png_base64");
  });

  it("keeps a still that is too long as a picture of itself", async () => {
    const long = { ...RUNS, still: { step: 0, time: 1, svg: "<g/>".repeat(50) } } as CheckResult;
    expect((await check(JOB, checker({ check: async () => long }))).still).toBe(`<image width="960" height="540" href="data:image/png;base64,${btoa("png")}"/>`);
  });

  it("stops one that takes too long, and says so", async () => {
    const slow: Checker["check"] = (_, { signal }) => new Promise((_done, failed) => signal.addEventListener("abort", () => failed(new DOMException("", "AbortError"))));
    const answer = await check({ ...JOB, timeoutMs: 5 }, checker({ check: slow }));
    expect(answer.ok).toBe(false);
    expect(answer.words).toMatch(/took longer/);
  });

  it("always answers the app, and never throws", async () => {
    await answerCheck(JOB, checker());
    expect(JSON.parse((answerApp.mock.calls[0]![1] as { text: string }).text).ok).toBe(true);
    await answerCheck(JOB, checker({ read: () => { throw new Error("Not an animation"); } }));
    expect(answerApp).toHaveBeenLastCalledWith("one", { error: "Not an animation" });
  });
});
