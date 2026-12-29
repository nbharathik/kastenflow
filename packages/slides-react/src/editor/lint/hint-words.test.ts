import { describe, expect, it } from "vitest";

import { forPeople } from "./hint-words.ts";

describe("a hint for people", () => {
  it("leaves out the names of tools, and no other words in brackets", () => {
    expect(forPeople("Write in it (set_text), or delete the empty box (delete_elements).")).toBe("Write in it, or delete the empty box.");
    expect(forPeople("Use a layout with a place for both (apply_layout: image-full, title-image).")).toBe("Use a layout with a place for both.");
    expect(forPeople("Make it larger (16 or more).")).toBe("Make it larger (16 or more).");
  });
});
