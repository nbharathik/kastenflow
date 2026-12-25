import { expect, it } from "vitest";

import { dropField, fillFields, markField, nameFrom, renameField } from "./fields";

it("makes picked words a field, names it, and takes it back", () => {
  const text = "Quiz me on photosynthesis, and photosynthesis only.";
  const made = markField(text, 10, 25, [])!;
  expect(made).toEqual({ text: "Quiz me on {{photosynthesis}}, and photosynthesis only.", name: "photosynthesis" });
  const named = renameField(made.text, "photosynthesis", "Topic");
  expect(named).toBe("Quiz me on {{Topic}}, and photosynthesis only.");
  expect(dropField(named, "Topic")).toBe("Quiz me on Topic, and photosynthesis only.");
  // Nothing picked, or a piece of one that is there.
  expect(markField(text, 4, 5, [])).toBeNull();
  expect(markField(named, 13, 16, ["Topic"])).toBeNull();
});

it("fills the fields and leaves every other brace", () => {
  expect(fillFields("On {{Topic}} for {{Who}}, {{x}}", { Topic: " $& {{Who}} ", Who: "me" })).toBe("On $& {{Who}} for me, {{x}}");
});

it("names an action after its question", () => {
  expect(nameFrom("Give me five questions about cells? And answers.")).toBe("Give me five questions about cells");
});
