import { describe, expect, it } from "vitest";

import { passedPlaces } from "./InkLayer.tsx";

const place = (clientX: number, clientY: number) => ({ clientX, clientY });

describe("where the pen was between two frames", () => {
  it("is every place that makes a difference to the line", () => {
    expect(passedPlaces(place(9, 9), [place(0, 0), place(1, 0), place(3, 0), place(3, 1), place(3, 5)])).toEqual([place(0, 0), place(3, 0), place(3, 5)]);
  });

  it("is the place it is at, where the page is told no more", () => {
    expect(passedPlaces(place(9, 9), [])).toEqual([place(9, 9)]);
  });
});
