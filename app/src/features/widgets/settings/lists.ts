// The settings that stand once for each entry, and what else changes with one
// of them: a tick stays with its step, the picked option keeps its name.

import { numbersOf, one, optionOf } from "../model/table";
import type { Changes, Part } from "../model/types";

/** The changes for one entry other than it was: `value` null takes it away. */
export function changeEntry(part: Part, key: string, index: number, value: string | null): Changes {
  const before = part.settings.filter((setting) => setting.key === key).map((setting) => setting.value);
  const next = value === null ? before.filter((_, i) => i !== index) : [...before.slice(0, index), value, ...before.slice(index + 1)];
  const changes: Record<string, string | readonly string[] | null> = { [key]: next.length ? next : null };
  if (part.kind === "steps" && key === "step" && value === null) {
    const done = one(part, "done");
    if (done) {
      const left = numbersOf(done).flatMap((n) => (n === index + 1 ? [] : [n > index + 1 ? n - 1 : n]));
      const line = left.join(", ");
      if (line !== done) changes.done = line || null;
    }
  }
  if (part.kind === "choice" && key === "option" && value !== null && before[index] !== undefined) {
    const picked = one(part, "value");
    const label = optionOf(value).label;
    if (picked && picked === optionOf(before[index]).label && label) changes.value = label;
  }
  return changes;
}
