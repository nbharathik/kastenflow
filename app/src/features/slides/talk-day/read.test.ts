import { describe, expect, it } from "vitest";

import { readTalk } from "./read";

// A Wednesday.
const now = new Date(2026, 9, 7, 9, 0);
const read = (text: string) => readTalk(text, { now, weekStart: 1 });

describe("a talk said in words", () => {
  it.each([
    ["Talk on Friday at 10, 15 minutes, Room 4", { day: "2026-10-09", time: "10:00", minutes: 15, place: "Room 4" }],
    ["Talk on Friday at 10:30 in Room 4", { day: "2026-10-09", time: "10:30", place: "Room 4" }],
    ["tomorrow at 2, half an hour", { day: "2026-10-08", time: "14:00", minutes: 30 }],
    ["friday 9 october at 10.15, 20 min, Aula, for the committee", { day: "2026-10-09", time: "10:15", minutes: 20, place: "Aula", audience: "the committee" }],
    ["1 hour on 12 October", { day: "2026-10-12", minutes: 60 }],
    ["1h30 on 12 October in the library", { day: "2026-10-12", minutes: 90, place: "the library" }],
    ["in 3 days, 45 minutes", { day: "2026-10-10", minutes: 45 }],
    ["2026-11-02 14:00, Room 12b", { day: "2026-11-02", time: "14:00", place: "Room 12b" }],
    ["Room 4", { place: "Room 4" }],
    ["15 minutes", { minutes: 15 }],
    ["", {}],
  ])("%s", (text, talk) => {
    expect(read(text)).toEqual(talk);
  });

  it("leaves a number in a place alone", () => {
    expect(read("Friday, Building 7, Room 204")).toEqual({ day: "2026-10-09", place: "Building 7, Room 204" });
  });

  it("reads a line as it is typed without ever failing", () => {
    const line = "Talk on Friday at 10, 15 minutes, Room 4 for the committee";
    for (let end = 0; end <= line.length; end++) expect(() => read(line.slice(0, end))).not.toThrow();
  });
});
