// What sums call the parts of a widget.

import { infoOf, one } from "./table";
import type { Part } from "./types";

/** A title in small letters with `_` for everything that is no letter or digit: “Interest rate (%)” is `interest_rate`. */
export function slug(title: string): string {
  return title
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{Alphabetic}\p{N}]+/gu, "_")
    .replace(/^_+|_+$/g, "");
}

/** Whether sums can use a part of this kind. */
export function hasName(kind: string): boolean {
  return infoOf(kind)?.settings.name !== undefined;
}

/** A part's name; empty when it has neither a name nor a title. */
export function nameOf(part: Part): string {
  return slug(one(part, "name") ?? "") || slug(part.title);
}

/** Every part a sum can use, by its name; the first of two equal names wins. */
export function namesOf(root: Part): Map<string, Part> {
  const names = new Map<string, Part>();
  const walk = (part: Part) => {
    const name = hasName(part.kind) ? nameOf(part) : "";
    if (name !== "" && !names.has(name)) names.set(name, part);
    part.parts.forEach(walk);
  };
  walk(root);
  return names;
}
