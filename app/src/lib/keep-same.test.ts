import { expect, it } from "vitest";

import { keepSame } from "./keep-same";

it("keeps what was there when nothing changed, and takes what did", () => {
  const old: { pending: number; notices: string[] } | null = { pending: 0, notices: ["a"] };
  expect(keepSame(old, { pending: 0, notices: ["a"] })).toBe(old);
  const next = { pending: 1, notices: ["a"] };
  expect(keepSame(old, next)).toBe(next);
  expect(keepSame<typeof old | null>(null, next)).toBe(next);
  expect(keepSame<typeof old | null>(old, null)).toBeNull();
});
