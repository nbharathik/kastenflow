import { describe, expect, it } from "vitest";

import { plainWords, tableAt } from "./page-table";

const BODY = `# Trip

\`\`\`md
## Expenses
| Not | this |
| --- | --- |
| 1 | 2 |
\`\`\`

## Expenses ##

Some words first.

| Item | Price |
|:--|--:|
| **Train** \\| bus | 1,250 |
| [[Rome\\|Hotel]] |
Not a cell | 3 | 4

### Later
a | b
- | -
x | y

Notes
-----

| only | here |
| --- | --- |
`;

describe("a table of the page", () => {
  it("is the first one under its heading, never one in a code block", () => {
    expect(tableAt(BODY, "expenses")).toEqual({
      columns: ["Item", "Price"],
      rows: [["Train | bus", "1,250"], ["Hotel", ""], ["Not a cell", "3"]],
    });
  });

  it("is found by its number, and under an underlined heading", () => {
    expect(tableAt(BODY, "2")).toEqual({ columns: ["a", "b"], rows: [["x", "y"]] });
    expect(tableAt(BODY, "Notes")).toEqual({ columns: ["only", "here"], rows: [] });
    expect(tableAt(BODY, "Trip")?.columns).toEqual(["Item", "Price"]);
  });

  it("is null when there is none", () => {
    for (const which of ["", "9", "0", "Income"]) expect(tableAt(BODY, which)).toBeNull();
    expect(tableAt("", "1")).toBeNull();
    expect(tableAt("Title\n---\n\ntext", "1")).toBeNull();
  });

  it("reads Windows line ends", () => {
    expect(tableAt(BODY.replaceAll("\n", "\r\n"), "2")?.rows).toEqual([["x", "y"]]);
  });
});

it("strips the marks and keeps the words", () => {
  expect(plainWords("*a* **b** ~~c~~ `*d*` [e](http://x.y) snake_case 2 * 3 * 4 \\*f\\*")).toBe("a b c *d* e snake_case 2 * 3 * 4 *f*");
});
