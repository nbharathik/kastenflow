import { beforeAll, expect, test } from "vitest";

import { formulas, type Formulas } from "./formulas";

let math: Formulas;
beforeAll(async () => {
  math = await formulas();
});

/** A formula without the font every run names, and without the marks of the format's own names. */
const short = (tex: string, display = true) =>
  (math(tex, display) ?? "TEX")
    .replace(/<w:rPr>.*?<\/w:rPr>/g, "")
    .replace(/ xml:space="preserve"/g, "")
    .replace(/<(\/?)m:/g, "<$1");

test("fractions, roots and scripts", () => {
  expect(short("\\frac{a}{b}", false)).toBe("<oMath><f><num><r><t>a</t></r></num><den><r><t>b</t></r></den></f></oMath>");
  expect(short("\\sqrt[3]{x}")).toContain("<rad><deg><r><t>3</t></r></deg><e><r><t>x</t></r></e></rad>");
  expect(short("\\sqrt{x}")).toContain('<radPr><degHide m:val="1"/></radPr><deg/>');
  expect(short("x_1^2")).toContain("<sSubSup><e><r><t>x</t></r></e><sub><r><t>1</t></r></sub><sup><r><t>2</t></r></sup></sSubSup>");
  expect(short("\\binom{n}{k}")).toContain('<begChr m:val="("/><endChr m:val=")"/></dPr><e><f><fPr><type m:val="noBar"/>');
});

test("a sum holds what it is a sum of, and no more", () => {
  const sum = short("\\sum_{i=1}^{n} i = 3");
  expect(sum).toContain('<chr m:val="∑"/><limLoc m:val="undOvr"/>');
  expect(sum).toContain("</sup><e><r><t>i</t></r></e></nary><r><t>=</t></r>");
  expect(short("\\int f")).toContain('<subHide m:val="1"/><supHide m:val="1"/>');
});

test("functions, accents, brackets and tables", () => {
  expect(short("\\sin x")).toContain('<func><fName><r><rPr><sty m:val="p"/></rPr><t>sin</t></r></fName><e><r><t>x</t></r></e></func>');
  expect(short("\\hat{x}")).toContain('<acc><accPr><chr m:val="\u0302"/></accPr>');
  expect(short("\\left.x\\right|")).toContain('<begChr m:val=""/><endChr m:val="|"/>');
  expect(short("\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}").match(/<mr>/g)).toHaveLength(2);
  expect(short("\\begin{aligned}a&=b\\\\c&=d\\end{aligned}")).toContain("<eqArr><e><r><t>a</t></r><r><t>&amp;</t></r><r><t>=</t></r>");
  expect(short("\\text{if } \\mathbb{R}")).toMatch(/<nor m:val="1"\/><\/rPr><t>if\s<\/t>.*<scr m:val="double-struck"\/>/);
});

test("what KaTeX does not know, or cannot read, is left to the caller", () => {
  expect(math("\\nothing{x} + 1", true)).toBeNull();
  expect(math("\\frac{", true)).toBeNull();
});
