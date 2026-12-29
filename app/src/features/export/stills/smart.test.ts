import { expect, it } from "vitest";

import { lengthWords, sizeWords } from "./file";
import { descriptionIn, tagsIn } from "./smart";

it("finds the tags a smart page reads, and what its manifest says it is", () => {
  expect(tagsIn('kasten.query({ tag: "paper", limit: 5 });\nwatch({tag:\'#task\'})\nconst stage: "x"')).toEqual(["paper", "task"]);
  const manifest = "version: 1\ntitle: Papers\ndescription: What we read # so far\nqueries:\n  all:\n    tag: paper\n";
  expect(tagsIn(manifest)).toEqual(["paper"]);
  expect(descriptionIn(manifest)).toBe("What we read");
  expect(descriptionIn("title: Papers\n")).toBe("");
});

it("says sizes and lengths for a person", () => {
  expect([sizeWords(1), sizeWords(1400), sizeWords(2_345_678)]).toEqual(["1 byte", "1.4 KB", "2.3 MB"]);
  expect([lengthWords(185), lengthWords(3729)]).toEqual(["3:05", "1:02:09"]);
});
