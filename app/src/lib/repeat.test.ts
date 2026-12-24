// The cases the core is held to as well (repeat_tests.rs).

import { describe, expect, it } from "vitest";

import cases from "../../../fixtures/days/repeat.json";
import { tasksIn } from "../features/workspace/tasks";
import { nextText, tickBody, withDay } from "./repeat";
import { dueAt } from "./due";

describe("to-dos that repeat", () => {
  it("finds the next day from the words and guesses nothing", () => {
    for (const { text, today, next } of cases.next) {
      const again = nextText(text, today);
      expect(again === null ? null : dueAt(again)!.day, text).toBe(next);
    }
  });

  it("sets a day where it stands", () => {
    for (const { text, day, out } of cases.day) expect(withDay(text, day), text).toBe(out);
  });

  it("writes the next one and takes it back", () => {
    for (const { name, body, line, done, today, out, next } of cases.tick) {
      const ticked = tickBody(body, tasksIn(body), line, done, today);
      expect(ticked?.body ?? null, name).toBe(out);
      expect(ticked?.next?.line ?? null, name).toBe(next);
      if (!done || !ticked) continue;
      const back = tickBody(ticked.body, tasksIn(ticked.body), line, false, today)!;
      expect(back.body, name).toBe(body);
      expect(back.takenBack, name).toBe(ticked.next !== null);
    }
  });
});
