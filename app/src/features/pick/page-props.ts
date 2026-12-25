// Which of the properties pages have is their status and which their date, for
// the bar's S and D.

import type { PropDef } from "../../lib/vault/types";

const named = (properties: readonly PropDef[], name: string) => properties.find((p) => p.key.toLowerCase() === name);

/** The select called "status", or null when the pages have none. */
export function statusDef(properties: readonly PropDef[]): PropDef | null {
  const def = named(properties, "status");
  return def?.type === "select" ? def : null;
}

/** The due date, else the first date there is; null without any. */
export function dateDef(properties: readonly PropDef[]): PropDef | null {
  const due = named(properties, "due");
  return due?.type === "date" ? due : (properties.find((p) => p.type === "date") ?? null);
}
