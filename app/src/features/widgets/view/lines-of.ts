import type { Part } from "../model/types";

/** A part's lines, as they would be written. */
export function linesOf(part: Part): string[] {
  const own = [part.title ? `${part.kind}: ${part.title}` : part.kind, ...part.settings.map(({ key, value }) => `${key}: ${value}`.trimEnd())];
  return [...own, ...part.parts.flatMap((child) => linesOf(child).map((line, i) => (i === 0 ? `- ${line}` : `  ${line}`)))];
}
