import { describe, expect, it } from "vitest";

import { kindOf, onItsSide } from "./pictures";
import { wrapped } from "./card";

/** A JPEG's start with an orientation in its Exif block. */
const photo = (orientation: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xda, 0, 0]);

describe("pictures", () => {
  it("goes by the bytes, not the name", () => {
    expect(kindOf(new TextEncoder().encode('<?xml version="1.0"?><svg xmlns="x"/>'))).toBe("svg");
    expect(kindOf(new TextEncoder().encode("<html><script>"))).toBeNull();
    expect(kindOf(new Uint8Array())).toBeNull();
  });
  it("knows a photo that was taken on its side", () => {
    expect([1, 3, 6, 8].map((o) => onItsSide(photo(o)))).toEqual([false, false, true, true]);
    expect(onItsSide(photo(6).subarray(0, 24))).toBe(false);
  });
});

it("a card's title is broken at words, and inside one that is too long", () => {
  expect(wrapped("one two three", 7, (s) => s.length)).toEqual(["one two", "three"]);
  expect(wrapped("abcdefghij", 4, (s) => s.length)).toEqual(["abcd", "efgh", "ij"]);
});
