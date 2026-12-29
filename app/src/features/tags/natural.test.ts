import { expect, it } from "vitest";

import { naturalKey } from "./natural";

const sorted = (texts: string[]) => [...texts].sort((a, b) => (naturalKey(a) < naturalKey(b) ? -1 : naturalKey(a) > naturalKey(b) ? 1 : 0));

it("puts texts in the order a person expects, as the browser would", () => {
  const texts = ["", " a", "(draft)", "[x]", "2nd", "10th", "alfa", "Älg", "Item 1", "item 2", "Item 10", "naïve 3", "Straße", "strasse 2", "v1.2", "v1.10", "Zoo", "Ωmega", "東京"];
  const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
  expect(sorted(texts)).toEqual([...texts].sort(collator.compare));
});

it("takes the same text written two ways as one", () => {
  expect(naturalKey("Cafe\u0301")).toBe(naturalKey("café"));
  expect(naturalKey("v007")).toBe(naturalKey("V7"));
});
