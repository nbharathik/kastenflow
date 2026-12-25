import { expect, it } from "vitest";

import { sentencesOfNotes } from "./notes";

it("says the notes without their marks or the places of the clicks", () => {
  expect(sentencesOfNotes("# Welcome\n\nSay **hello** to _all_. Then\nwait. [click]\n\n- First [the plan](https://example.com/x)\n- `two`\n\n> Quoted ==here==", "en")).toEqual(["Welcome", "Say hello to all.", "Then wait.", "First the plan", "two", "Quoted here"]);
});

it("skips code with a word, and keeps signs that are no marks", () => {
  expect(sentencesOfNotes("Use snake_case_names, 2 * 3 * 4.\n```\nrm x\n```\nDone.", "en")).toEqual(["Use snake_case_names, 2 * 3 * 4.", "Code, skipped.", "Done."]);
});
