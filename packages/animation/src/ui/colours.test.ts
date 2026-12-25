import { expect, test } from "vitest";

import { pieces } from "./colours";

test.each([
  'const a = `x ${b + "c"} y`; // end',
  "step(\"One\");\n\n/* two\nlines */ play(x, 4.5, /r/g, true);",
  "broken( `never ends ${ ",
  "",
])("the painted words are exactly the code: %j", (code) => {
  expect(pieces(code).map((piece) => piece.text).join("")).toBe(code);
});

test("words, calls and numbers have their colours", () => {
  expect(pieces("const r = dot(4);").filter((piece) => piece.ink)).toEqual([
    { text: "const", ink: "word" },
    { text: "dot", ink: "call" },
    { text: "4", ink: "number" },
  ]);
});
