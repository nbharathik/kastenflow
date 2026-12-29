// What still stands between a provider form and saving, as one short line,
// and the field it is about.

import type { Preset } from "./presets";
import { isUrl } from "./where";

export interface Problem {
  at: "name" | "address" | "key" | "model";
  text: string;
}

interface Typed {
  name: string;
  baseUrl: string;
  model: string;
  key: string;
  service: Preset;
  /** The provider exists already: its key may be stored, or left out on purpose. */
  saved: boolean;
  /** Names other providers have. */
  taken: readonly string[];
}

/** The first thing missing or wrong, in the order the form asks; null when it can be saved. */
export function problemOf({ name, baseUrl, model, key, service, saved, taken }: Typed): Problem | null {
  if (!name.trim()) return { at: "name", text: "Give it a name" };
  if (!saved && taken.some((t) => t.toLowerCase() === name.trim().toLowerCase())) return { at: "name", text: "Another provider has this name" };
  if (!isUrl(baseUrl)) return { at: "address", text: "The address starts with http:// or https://" };
  if (!saved && service.group === "key" && !key.trim()) return { at: "key", text: `Paste your key from ${service.label}` };
  if (!model.trim()) return { at: "model", text: "Choose the model new chats start with" };
  return null;
}
