import { describe, expect, it } from "vitest";

import { sumLine } from "./sum";

describe("what picked cells add up to", () => {
  it.each([
    [["1", "2", "words", ""], "Sum 3 · Average 1.5 · 2 numbers"],
    [["0.1", "0.2"], "Sum 0.3 · Average 0.15 · 2 numbers"],
    [["€1,200.50", "€ 99.50"], "Sum €1,300 · Average €650 · 2 numbers"],
    [["40%", "-10%"], "Sum 30% · Average 15% · 2 numbers"],
    [["3 kg", "4 kg"], "Sum 7 kg · Average 3.5 kg · 2 numbers"],
  ])("%j", (cells, line) => expect(sumLine(cells)).toBe(line));

  it.each([[["5"]], [["a", "b"]], [["€5", "$5"]], [["3 kg", "4"]], [["2026-10-02", "2026-10-03"]], [["10,5", "2,5"]]])("says nothing for %j", (cells) => {
    expect(sumLine(cells)).toBeNull();
  });
});
