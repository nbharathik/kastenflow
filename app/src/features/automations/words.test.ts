import { describe, expect, it } from "vitest";

import { emptyDraft, problemsOf, stepsFor, withStep } from "./draft";
import { STARTERS } from "./starters";
import type { Draft, Run } from "./types";
import { nextTime, withChoice } from "./when";
import { askedWords, lengthWords, sentence, usedWords, waitingWords } from "./words";

const draft = (part: Partial<Draft>): Draft => ({ ...emptyDraft(), title: "One", ...part });

describe("an automation in a sentence", () => {
  it("says when, what, and that it only proposes", () => {
    expect(STARTERS.map(({ draft }) => sentence(draft))).toEqual([
      "Every Friday at 16:00: gather your week and propose a review page.",
      "Every day at 17:00: ask the built-in chat and propose its changes.",
      "Every Monday at 09:00: find the projects that sleep and propose a list for the journal.",
      "Every Sunday at 10:00: find links you could make and propose a page of them.",
      "Every day at 18:00: gather your day and propose a summary for the journal.",
    ]);
  });

  it("names the steps in their order, and projects by their title", () => {
    const reading = draft({ when: { kind: "tag", tag: "#read-later" }, steps: [{ kind: "move", project: "reading" }, { kind: "journal", text: "{{link}}" }] });
    expect(sentence(reading, () => "Reading")).toBe("When a note gets #read-later: propose to move it to project Reading and add a line to the journal.");
  });

  it("tells an agent after the steps before it", () => {
    const both = draft({ when: { kind: "tag", tag: "paper" }, steps: [{ kind: "journal", text: "{{link}}" }, { kind: "ask", engine: "codex" }] });
    expect(sentence(both)).toBe("When a note gets #paper: propose to add a line to the journal, then ask Codex and propose its changes.");
  });

  it("says honestly when nothing is looked at first", () => {
    const direct = draft({ when: { kind: "capture" }, steps: [{ kind: "add-tag", tag: "new" }, { kind: "journal", text: "x" }], withoutReview: true });
    expect(sentence(direct)).toBe("When something is captured: give it #new and add a line to the journal, without asking you.");
  });

  it("names the agent and its model", () => {
    expect(askedWords({ kind: "ask", engine: "claude-code", model: "opus" })).toBe("Claude Code, Opus");
    expect(askedWords({ kind: "ask", engine: "codex", model: "gpt-6-sol" })).toBe("Codex, gpt-6-sol");
    expect(askedWords({ kind: "ask", engine: "chat", provider: "OpenRouter" })).toBe("Built-in chat, OpenRouter, your usual model");
  });

  it("has words for every start, and for what is not filled in yet", () => {
    const starts = (when: Draft["when"]) => sentence(draft({ when }));
    const week = (...days: string[]) => starts({ kind: "time", every: "week", at: "08:00", days: days as never });
    expect(week("wednesday", "monday")).toBe("Every Monday and Wednesday at 08:00: nothing yet.");
    expect(week("monday", "tuesday", "wednesday", "thursday", "friday")).toMatch(/^Every weekday at/);
    expect(week()).toMatch(/^Every week at/);
    expect(starts({ kind: "time", every: "month", at: "08:00", day: 2 })).toMatch(/^On the 2nd of every month at 08:00:/);
    expect(starts({ kind: "time", every: "month", at: "08:00", day: 31 })).toMatch(/^On the 31st of every month \(or its last day\) at/);
    expect(starts({ kind: "time", every: "month", at: "08:00", day: 11 })).toMatch(/^On the 11th/);
    expect(starts({ kind: "button" })).toMatch(/^When you press Run:/);
    expect(starts({ kind: "tag", tag: "" })).toMatch(/^When a note gets a tag:/);
  });
});

describe("a run in words", () => {
  const run = (part: Partial<Run>) => ({ started: 0, ended: 0, turns: 0, tokens: 0, dollars: null, ...part }) as Run;
  it("says how long it took and what it used, the cost as an estimate", () => {
    expect(lengthWords(run({ ended: 400 }))).toBe("under a second");
    expect(lengthWords(run({ ended: 1000 }))).toBe("1 second");
    expect(lengthWords(run({ ended: 125_000 }))).toBe("2 min 5 s");
    expect(usedWords(run({}))).toBe("");
    expect(usedWords(run({ turns: 1, tokens: 900 }))).toBe("1 request, 900 tokens");
    expect(usedWords(run({ turns: 4, tokens: 900, dollars: 0.061 }))).toBe("4 requests, 900 tokens, about $0.06 (an estimate)");
  });
  it("names what results wait from", () => {
    expect(waitingWords(["Weekly review"])).toBe("Results waiting from Weekly review");
    expect(waitingWords(["A", "B"])).toBe("Results waiting from A and B");
    expect(waitingWords(["A", "B", "C"])).toBe("Results waiting from A and 2 more");
  });
});

describe("the next time", () => {
  const now = new Date(2026, 1, 27, 16, 0); // A Friday, 27 February.
  it("is after now, on the days chosen", () => {
    expect(nextTime({ kind: "time", every: "week", days: ["friday"], at: "16:00" }, now)).toEqual(new Date(2026, 2, 6, 16, 0));
    expect(nextTime({ kind: "time", every: "day", at: "16:01" }, now)).toEqual(new Date(2026, 1, 27, 16, 1));
  });
  it("takes a shorter month's last day", () => {
    expect(nextTime({ kind: "time", every: "month", day: 31, at: "09:00" }, now)).toEqual(new Date(2026, 1, 28, 9, 0));
    expect(nextTime({ kind: "time", every: "month", day: 27, at: "09:00" }, now)).toEqual(new Date(2026, 2, 27, 9, 0));
  });
  it("is none without a clock, a time or a day", () => {
    expect(nextTime({ kind: "button" }, now)).toBeNull();
    expect(nextTime({ kind: "time", every: "day", at: "" }, now)).toBeNull();
    expect(nextTime({ kind: "time", every: "week", days: [], at: "09:00" }, now)).toBeNull();
  });
  it("keeps the time of day from one schedule to the next", () => {
    expect(withChoice({ kind: "time", every: "day", at: "07:30" }, "week")).toEqual({ kind: "time", every: "week", at: "07:30", days: ["monday"] });
  });
});

describe("what stands in the way", () => {
  it("is nothing for the starters", () => {
    for (const { id, draft } of STARTERS) expect(problemsOf(draft), id).toEqual({ steps: {}, limits: {} });
  });
  it("offers only the steps that fit the start, and one agent, last", () => {
    const timed = draft({ when: { kind: "button" } });
    expect(stepsFor(timed)).toEqual(["journal", "create", "fill", "ask"]);
    const asked = withStep({ ...timed, withoutReview: true }, { kind: "ask", engine: "codex" });
    expect(asked.withoutReview).toBe(false);
    expect(stepsFor(asked)).not.toContain("ask");
    expect(withStep(asked, { kind: "journal", text: "x" }).steps.map((s) => s.kind)).toEqual(["journal", "ask"]);
  });
  it("names a step without a note, the tag that would start it again and a limit out of range", () => {
    const steps: Draft["steps"] = [{ kind: "move" }];
    expect(problemsOf(draft({ when: { kind: "button" }, steps })).steps[0]).toMatch(/No note starts/);
    expect(problemsOf(draft({ when: { kind: "tag", tag: "Later" }, steps: [{ kind: "add-tag", tag: "#later" }] })).steps[0]).toMatch(/start it again/);
    expect(problemsOf(draft({ when: { kind: "button" }, steps: [{ kind: "journal", text: "{{link}}" }] })).steps[0]).toMatch(/no note does/);
    const over = emptyDraft();
    over.limits.turns = 51;
    over.limits.minutes = Number.NaN;
    expect(problemsOf(over).limits).toEqual({ turns: "From 1 to 50", minutes: "From 1 to 30" });
  });
});
