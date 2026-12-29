import { expect, test } from "vitest";

import { after, answer, back, begin, isOver, onward, summaryOf } from "./talk";

test("the questions come in order, and the last one ends the project", () => {
  expect(after("active")).toBe("step");
  expect(after("day")).toBe("word");
  expect(after("word")).toBeNull();
});

test("it goes on and back among the projects it began with", () => {
  const talk = begin(["a", "b"]);
  expect(onward(talk)).toMatchObject({ at: 1, question: "active" });
  expect(back(onward(talk)).at).toBe(0);
  expect(isOver(onward(onward(talk)))).toBe(true);
  expect(isOver(onward(onward(onward(talk))))).toBe(true);
});

test("the summary says only what was done", () => {
  let talk = begin(["a", "b", "c"]);
  expect(summaryOf(talk)).toEqual(["None marked as reviewed"]);
  talk = answer(talk, "a", (had) => ({ steps: had.steps + 1, reviewed: true }));
  talk = answer(talk, "a", (had) => ({ steps: had.steps + 1 }));
  talk = answer(talk, "b", () => ({ status: "Paused", reviewed: true, day: null, word: true }));
  expect(summaryOf(talk)).toEqual(["2 projects reviewed", "1 paused", "2 steps added", "1 deadline changed", "1 sentence written"]);
});
