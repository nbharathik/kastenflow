import { type AnimationSettings, writeAnimation } from "@kasten-slides/animation/file";
import type { Deck, Element } from "@kasten-slides/wasm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { REPLACES_KEY } from "../../animation/undecided.ts";
import { type Kit, mountDialogs } from "../dialogs/test-kit.tsx";
import type { AnimationHost } from "../animation-host.ts";
import { type Check, animationIssues, forgetResults, newSteps, takeNewSteps, tryAnimations } from "./animations.ts";
import { NOTHING_LATER, withLater } from "./later.ts";
import { runPreflight } from "./preflight.ts";
import type { PreflightIssue } from "./types.ts";

let kit: Kit | null = null;
beforeEach(forgetResults);
afterEach(() => {
  void kit?.session.dispose();
  kit = null;
});

const steps = (...names: string[]): { name: string; at: number; seconds: number; auto?: boolean }[] => names.map((name, i) => ({ name, at: i, seconds: 1 }));
const moving = (id: string, extra: object = {}): Element => ({ type: "image", id, x: 60, y: 100, w: 400, h: 200, src: `assets/${id}.animation.svg`, ...extra }) as unknown as Element;

interface Held {
  settings?: Partial<AnimationSettings>;
  known?: boolean;
  code?: string;
}
/** A slide with these elements, in a host that holds these files. */
async function on(elements: Element[], files: Record<string, Held>): Promise<{ kit: Kit; host: AnimationHost; files: Record<string, Held>; opened: () => number }> {
  kit = await mountDialogs({ elements });
  let count = 0;
  const host: AnimationHost = {
    open: async (path) => {
      count++;
      const held = files[path.replace(/^assets\/|\.animation\.svg$/g, "")];
      if (!held) throw new Error("gone");
      return { text: writeAnimation({ settings: { title: "Moves", ...held.settings }, code: held.code ?? "" }), inputs: {}, known: held.known ?? true, hash: "1" };
    },
    allow: async () => {},
  };
  Object.assign(kit.host, { animations: host, readImage: async (path: string) => (files[path.replace(/^assets\/|\.animation\.svg$/g, "")] ? new Uint8Array([1]) : undefined) });
  return { kit, host, files, opened: () => count };
}
const rules = (issues: readonly PreflightIssue[]): string[] => issues.map((issue) => `${issue.element}: ${issue.rule}`).sort();

describe("what a look at a talk says about its animations", () => {
  it("names one that is not known, one without words, one whose steps changed and one that is gone, each on its slide", async () => {
    const { kit: here } = await on([moving("fine", { alt: "A ball" }), moving("new", { alt: "A ball" }), moving("mute"), moving("old", { alt: "x", animation: { steps: [0, 1, 2] } }), moving("lost")], {
      fine: {},
      new: { known: false },
      mute: {},
      old: { settings: { steps: steps("one", "two") } },
    });
    const report = await runPreflight(here.session, here.host, "present", { lint: false, animations: true });
    expect(rules([...report.errors, ...report.warnings])).toEqual(["lost: missing-image", "mute: animation-words", "new: animation-unknown", "old: animation-steps"]);
    expect(report.warnings.every((issue) => issue.slide === here.session.state.slideId)).toBe(true);
  });

  it("asks only what is quick when a show starts, and nothing for an export or a deck without animations", async () => {
    const { kit: here, opened } = await on([moving("new"), moving("lost")], { new: { known: false } });
    const quick = await runPreflight(here.session, here.host, "present", { lint: false });
    expect(rules([...quick.errors, ...quick.warnings])).toEqual(["lost: missing-image", "new: animation-unknown"]);
    const before = opened();
    await runPreflight(here.session, here.host, "pdf", { lint: false });
    expect(opened()).toBe(before);
  });

  it("does not ask for a click on one that is only a picture, and says that one waits for a decision", async () => {
    const { kit: here } = await on([moving("still", { alt: "x", animation: { start: "never" } }), { type: "text", id: "t", x: 0, y: 0, w: 50, h: 50, text: { paragraphs: [{ runs: [{ t: "Mine" }] }] } } as Element, moving("m", { [REPLACES_KEY]: ["t"] })], { still: { known: false }, m: { known: false } });
    expect(rules(await animationIssues(here.host, here.session.deck, { whole: true }))).toEqual(["m: animation-undecided"]);
  });
});

describe("steps that changed", () => {
  const picture = (own: number[]) => moving("m", { animation: { steps: own } }) as Parameters<typeof newSteps>[0];
  it("are steps that are gone or came at the end; a step somebody left out is their choice", () => {
    expect(newSteps(picture([0, 1, 2]), steps("a", "b"))).toEqual([0, 1]);
    expect(newSteps(picture([0, 1]), steps("a", "b", "c"))).toEqual([0, 1, 2]);
    expect(newSteps(picture([0, 2]), steps("a", "b", "c"))).toBeNull();
    expect(newSteps(picture([]), steps("a", "b"))).toBeNull();
  });

  it("are taken in one step of undo, with the clicks the slide needs, and the rest of the settings stays", async () => {
    const { kit: here } = await on([moving("m", { animation: { steps: [0, 1], loop: true, values: { a: "1" } } })], { m: { settings: { steps: steps("a", "b", "c", "d") } } });
    const { session } = here;
    expect(await takeNewSteps(session, { slide: session.state.slideId, element: "m" })).toBe(true);
    expect((session.slide.elements[0] as unknown as { animation: object }).animation).toEqual({ steps: [0, 1, 2, 3], loop: true, values: { a: "1" } });
    expect(session.slide.steps).toBe(3);
    session.undo();
    expect((session.slide.elements[0] as unknown as { animation: { steps: number[] } }).animation.steps).toEqual([0, 1]);
  });
});

describe("trying them out", () => {
  const run = async (host: AnimationHost, deck: Deck, check: Check, signal = new AbortController().signal): Promise<PreflightIssue[]> => {
    const found: PreflightIssue[] = [];
    await tryAnimations(host, deck, { signal, check, onFound: (issues) => found.push(...issues) });
    return found;
  };
  const fault = { error: { message: "x is not defined", line: 3, kind: "program" as const } };

  it("runs only programs that are known, one at a time, and names one with a mistake", async () => {
    const { kit: here, host } = await on([moving("a"), moving("b"), moving("new")], { a: {}, b: { code: "x" }, new: { known: false } });
    let now = 0;
    let most = 0;
    const check = vi.fn<Check>(async (file) => {
      most = Math.max(most, ++now);
      await new Promise((done) => setTimeout(done, 2));
      now--;
      return file.code === "x" ? fault : { error: null };
    });
    const found = await run(host, here.session.deck, check);
    expect(check).toHaveBeenCalledTimes(2);
    expect(most).toBe(1);
    expect(rules(found)).toEqual(["b: animation-error"]);
    expect(found[0]?.hint).toBe("x is not defined (line 3)");
  });

  it("keeps a result until the file's text changes", async () => {
    const { kit: here, host, files } = await on([moving("a")], { a: { code: "x" } });
    const check = vi.fn<Check>(async () => fault);
    await run(host, here.session.deck, check);
    expect(await run(host, here.session.deck, check)).toHaveLength(1);
    expect(check).toHaveBeenCalledTimes(1);
    files.a = { code: "y" };
    await run(host, here.session.deck, check);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it("can be stopped: the next is not begun and nothing is said of the one that ran", async () => {
    const { kit: here, host } = await on([moving("a"), moving("b")], { a: {}, b: {} });
    const stop = new AbortController();
    const check = vi.fn<Check>(async () => {
      stop.abort();
      throw new DOMException("Stopped", "AbortError");
    });
    expect(await run(host, here.session.deck, check, stop.signal)).toEqual([]);
    expect(check).toHaveBeenCalledTimes(1);
  });
});

describe("a report that is looked at", () => {
  it("loses what was played or put right, and gains what was found, once", () => {
    const issue = (id: string, rule: string, severity: "error" | "warning" = "warning"): PreflightIssue => ({ id, rule, severity, slide: "s", element: "e", file: `${id}.svg`, message: "" });
    const report = { format: "present" as const, errors: [], warnings: [issue("a", "animation-unknown"), issue("b", "animation-steps")], reductions: [], unchecked: [] };
    expect(withLater(report, NOTHING_LATER)).toBe(report);
    const broken = issue("a!", "animation-error", "error");
    const now = withLater(report, { found: [broken, broken], played: ["a.svg"], settled: ["b"] });
    expect(now.warnings).toEqual([]);
    expect(now.errors).toEqual([broken]);
  });
});
