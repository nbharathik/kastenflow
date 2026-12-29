import { describe, expect, it, vi } from "vitest";

import { remembering } from "./recent";

describe("remembering what was made of a text", () => {
  it("makes it once for the same text, and forgets the one used longest ago", () => {
    const make = vi.fn((text: string) => text.toUpperCase());
    const read = remembering(2, make);
    expect(read("a")).toBe("A");
    expect(read("a")).toBe("A");
    expect(make).toHaveBeenCalledTimes(1);
    read("b");
    read("a");
    read("c");
    // "b" was used longest ago, so it went; "a" and "c" stay.
    read("a");
    read("c");
    expect(make).toHaveBeenCalledTimes(3);
    read("b");
    expect(make).toHaveBeenCalledTimes(4);
  });
});
