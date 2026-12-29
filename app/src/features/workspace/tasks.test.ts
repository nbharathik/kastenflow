import { describe, expect, it } from "vitest";

import { setTaskText, tasksIn } from "./tasks";

const BODY = "## Plan\r\n- [ ] Draft intro\r\n  - [x] Outline\r\n1. [ ] Numbered\r\n```\r\n- [ ] not a task\r\n```\r\n* [X] Done one\r\n";

describe("tasks", () => {
  it("finds to-dos outside code, with nesting and state", () => {
    expect(tasksIn(BODY)).toEqual([
      { line: 1, done: false, text: "Draft intro", depth: 0 },
      { line: 2, done: true, text: "Outline", depth: 1 },
      { line: 3, done: false, text: "Numbered", depth: 0 },
      { line: 7, done: true, text: "Done one", depth: 0 },
    ]);
  });

  it("leaves out a to-do that is still empty", () => {
    expect(tasksIn("- [ ] \n- [ ]\n- [ ] <br />\n- [ ] `code`\n").map((task) => task.line)).toEqual([3]);
  });

  it("changes the words of one line and keeps every other byte", () => {
    const [first, second, third] = tasksIn(BODY);
    expect(setTaskText(BODY, first!, "Draft @2026-10-02")).toBe(BODY.replace("Draft intro", "Draft @2026-10-02"));
    expect(setTaskText(BODY, second!, "[x] Out")).toBe(BODY.replace("Outline", "[x] Out"));
    expect(setTaskText(BODY, third!, "1. $&")).toBe(BODY.replace("Numbered", () => "1. $&"));
    expect(setTaskText(BODY.replace("Draft intro", "Changed"), first!, "x")).toBeNull();
  });
});
