import { describe, expect, it } from "vitest";

import { nearest } from "./fonts";
import { numberOf } from "./marks";

const faces = [400, 600, 700].flatMap((weight) => [false, true].map((italic) => ({ family: "Inter", weight, italic, files: [] })));

describe("the paper's fonts and numbers", () => {
  it("picks the weight a browser would", () => {
    const weightFor = (weight: number) => nearest(faces, { family: "Inter", weight, italic: false })?.weight;
    expect([300, 400, 500, 550, 650, 900].map(weightFor)).toEqual([400, 400, 400, 600, 700, 700]);
    expect(nearest(faces, { family: "Other", weight: 400, italic: false })).toBeNull();
  });

  it("numbers items as their list says", () => {
    expect([numberOf("decimal", 12), numberOf("lower-alpha", 28), numberOf("upper-roman", 14)]).toEqual(["12.", "ab.", "XIV."]);
  });
});
