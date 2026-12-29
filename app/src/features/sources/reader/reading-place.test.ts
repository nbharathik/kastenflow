import { beforeEach, expect, it } from "vitest";

import { keepPlace, lastPlace } from "./reading-place";

beforeEach(() => localStorage.clear());

it("keeps the page and how far down it, whatever its size in pixels", () => {
  keepPlace("sources/a.pdf", { page: 2, pages: 9, down: 0.25 }, 5);
  expect(lastPlace("sources/a.pdf")).toEqual({ page: 2, pages: 9, down: 0.25, at: 5 });
  expect(lastPlace("sources/b.pdf")).toBeNull();
});

it("reads a place an older version kept as a page alone", () => {
  localStorage.setItem("kasten.readerPages", JSON.stringify({ "sources/b.pdf": 3 }));
  expect(lastPlace("sources/b.pdf")).toMatchObject({ page: 3, down: 0 });
});
