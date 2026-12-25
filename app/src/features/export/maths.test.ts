// The person's own maths commands are in every export that draws formulas.

import { setMathCommands } from "@kasten-slides/animation/maths";
import { afterAll, beforeAll, expect, it } from "vitest";

import { ensureMathCommands } from "../maths/commands";
import { mathHtml } from "./html/math";
import { formulas } from "./word/formulas";

beforeAll(async () => {
  await ensureMathCommands();
  setMathCommands("\\newcommand{\\half}{\\frac{1}{2}}");
});
afterAll(() => setMathCommands(""));

it("draws a command of the vault on a web page and on paper", () => {
  expect(mathHtml("\\half", false)).toContain("<mfrac>");
});

it("makes a formula of Word from it, and keeps a formula's own meaning", async () => {
  const drawn = await formulas();
  expect(drawn("\\half", false)).toContain("<m:f>");
  expect(drawn("\\newcommand{\\half}{x}\\half", false)).not.toContain("<m:f>");
});
