import { describe, expect, it } from "vitest";

import { OverStore } from "./show-over.ts";

const quiet = { magnify: () => {}, ended: () => {}, askThere: () => false };

describe("Escape over a show", () => {
  it("puts away one thing at a time, the notes last, and only then is the show's own", () => {
    const over = new OverStore(quiet);
    over.toggleNotes();
    over.toggleLarger("a");
    over.toggle("slides");
    expect(over.escape()).toBe(true);
    expect(over.getSnapshot()).toMatchObject({ open: null, notes: true });
    expect(over.escape()).toBe(true);
    expect(over.getSnapshot()).toMatchObject({ larger: null, notes: true });
    expect(over.escape()).toBe(true);
    expect(over.getSnapshot().notes).toBe(false);
    expect(over.escape()).toBe(false);
  });
});
