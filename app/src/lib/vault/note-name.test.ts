import { expect, it } from "vitest";

import { isPagePath, withoutPageEnding } from "./note-name";

it("knows a page by its ending, in capitals or not", () => {
  for (const path of ["a.md", "a.MD", "x/Read Me.markdown", "x/B.Markdown"]) expect(isPagePath(path), path).toBe(true);
  for (const path of ["a.mdx", "md", "a.canvas", "amarkdown", "a.md.txt"]) expect(isPagePath(path), path).toBe(false);
  expect(withoutPageEnding("x/B.Markdown")).toBe("x/B");
  expect(withoutPageEnding("a.canvas")).toBe("a.canvas");
});
