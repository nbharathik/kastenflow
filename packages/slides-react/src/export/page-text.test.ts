import { expect, it } from "vitest";

import { apart, onPage } from "./page-text.ts";

it("keeps the part of a box that is on the page, and nothing of one beside it", () => {
  expect(onPage({ x: -10, y: 500, w: 30, h: 100 }, 960, 540)).toEqual({ x: 0, y: 500, w: 20, h: 40 });
  expect(onPage({ x: 960, y: 0, w: 30, h: 100 }, 960, 540)).toBeNull();
});

it("says a link once where a box and the words in it have the same one", () => {
  const box = { href: "https://a.example/", x: 0, y: 0, w: 100, h: 50 };
  const words = { ...box, x: 10, y: 10, w: 20, h: 10 };
  const other = { ...words, href: "https://b.example/" };
  expect(apart([box, words, other])).toEqual([box, other]);
  expect(apart([box, { ...box }])).toEqual([box]);
});
