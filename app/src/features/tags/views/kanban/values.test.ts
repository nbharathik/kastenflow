import { describe, expect, it } from "vitest";

import type { NoteMeta, PropDef } from "../../../../lib/vault/types";
import { isLate, toneOf } from "./values";

const note = (props: Record<string, unknown>) => ({ path: "library/a.md", title: "A", props }) as unknown as NoteMeta;
const shown = (key: string, type = "date") => ({ key, label: key, def: { key, type, options: [] } as PropDef });
const PRIORITY: PropDef = { key: "priority", type: "select", options: ["Low", "High"] };

describe("what a card says beside its values", () => {
  it("marks a deadline gone by, on a card not yet done", () => {
    const today = "2026-09-30";
    expect(isLate(note({ due: "2026-09-29" }), shown("due"), today)).toBe(true);
    expect(isLate(note({ due: "2026-09-30" }), shown("due"), today)).toBe(false);
    expect(isLate(note({ due: "2026-09-29", status: "Done" }), shown("due"), today)).toBe(false);
    expect(isLate(note({ start: "2026-09-29" }), shown("start"), today)).toBe(false);
    expect(isLate(note({ due: "2026-09-29" }), shown("due", "text"), today)).toBe(false);
  });

  it("takes its colour from the option, however it is written", () => {
    expect(toneOf(note({ priority: "high" }), PRIORITY)).toBe(toneOf(note({ priority: "High" }), PRIORITY));
    expect(toneOf(note({ priority: "High" }), PRIORITY)).toBeTruthy();
    expect(toneOf(note({}), PRIORITY)).toBeNull();
    expect(toneOf(note({ priority: "High" }), null)).toBeNull();
  });
});
