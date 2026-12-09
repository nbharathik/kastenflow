// Captures: the capture tag's database, which "Go to Captures" opens.

import { describe, expect, it } from "vitest";

import { CAPTURES_TAG, capturesPlace } from "./captures";

describe("Captures", () => {
  it("opens the capture tag's database", () => {
    expect(CAPTURES_TAG).toBe("capture");
    expect(capturesPlace).toEqual({ view: "tags", path: "#capture" });
  });
});
