// Numbers as people write them in cells and properties.

import { amountOf } from "../model/values";

/** A number, or a text that is one ("1,250.5", "€ 12", "12 pages"); null for anything else. */
export function numberIn(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  return typeof value === "string" ? (amountOf(value)?.value ?? null) : null;
}

export type Take = "count" | "sum" | "average" | "smallest" | "largest";

/** One number from many; null when there is nothing to work it out from. */
export function taken(take: Take, count: number, values: readonly number[]): number | null {
  if (take === "count") return count;
  const sum = values.reduce((a, b) => a + b, 0);
  // Adding tenths leaves dust in the last digits.
  if (take === "sum") return Number(sum.toPrecision(12));
  if (values.length === 0) return null;
  if (take === "average") return Number((sum / values.length).toPrecision(12));
  return values.reduce((a, b) => (take === "smallest" ? Math.min(a, b) : Math.max(a, b)));
}
