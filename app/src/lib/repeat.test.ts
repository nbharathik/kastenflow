// The cases the core is held to as well (repeat_tests.rs).

import { describe, expect, it } from "vitest";

import cases from "../../../fixtures/days/repeat.json";
import { tasksIn } from "../features/workspace/tasks";
import { nextDay, repeatOf, rowName, withDay, withoutDay } from "./repeat";
import { tickBody } from "./repeat-tick";
import { dueAt } from "./due";

describe("to-dos that repeat", () => {
  it("finds the next day from the words and guesses nothing", () => {
    for (const { text, today, next } of cases.next) {
      const repeat = repeatOf(text);
      expect(repeat && nextDay(repeat, dueAt(text)?.day ?? null, today), text).toBe(next);
    }
  });

  it("sets a day where it stands", () => {
    for (const { text, day, out } of cases.day) expect(withDay(text, day), text).toBe(out);
  });

  it("takes a day away with its time", () => {
    for (const { text, out } of cases.undated) expect(withoutDay(text), text).toBe(out);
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

  it("keeps its own day when it is ticked again and again", () => {
    for (const { text, times, out } of cases.chain) {
      let body = `- [ ] ${text}\n`;
      for (let line = 0; line < times; line++) {
        const due = dueAt(tasksIn(body)[line]!.text)!.day;
        const ticked = tickBody(body, tasksIn(body), line, true, due)!.body;
        expect(tickBody(ticked, tasksIn(ticked), line, false, due)!.body).toBe(body);
        body = ticked;
      }
      expect(body).toBe(out);
    }
  });
});

describe("what a list calls a to-do", () => {
  it("leaves out its day however it was written", () => {
    const named = (text: string, due: string | null = "2026-10-07") => rowName({ text, due });
    expect(named("Book flights @2026-10-07 09:00")).toBe("Book flights");
    // Written as a link: the list has it without the brackets.
    expect(named("Book flights 2026-10-07")).toBe("Book flights");
    expect(named("Call 2026-10-07 09:00 about the room")).toBe("Call about the room");
    expect(named("2026-10-07")).toBe("2026-10-07");
    // A day under another name, or one that is only spoken of, stays.
    expect(named("Book flights Wednesday")).toBe("Book flights Wednesday");
    expect(named("Read the notes of 2026-10-07", null)).toBe("Read the notes of 2026-10-07");
  });
});
