// What was typed for a reference and not saved yet, kept while the panel shows
// another tab or another reference, or is closed. Only for this window and
// this vault; saving or resetting forgets it.

import { useWorkspace } from "../workspace/store";

const kept = new WeakMap<object, Map<string, unknown>>();

function ofVault(): Map<string, unknown> {
  const { client } = useWorkspace.getState();
  if (!client) return new Map();
  const known = kept.get(client) ?? new Map<string, unknown>();
  kept.set(client, known);
  return known;
}

/** What was kept as `name`, if anything. */
export const keptEdit = <T>(name: string): T | undefined => ofVault().get(name) as T | undefined;

/** Keeps `edit` as `name`; null forgets it. */
export function keepEdit(name: string, edit: object | null): void {
  if (edit === null) ofVault().delete(name);
  else ofVault().set(name, edit);
}
