// Small things this computer remembers of each vault, in one record of its
// storage. Losing them is fine: they are where somebody was, not what they wrote.

import { useWorkspace } from "../../../workspace/store";

const MOST_VAULTS = 8;

/** The vault that is open, by its folder. */
export const vaultNow = (): string | null => useWorkspace.getState().client?.label ?? null;

function all(key: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** What is kept under `key` for the open vault, as it was found: the caller looks whether it is what it should be. */
export function keptHere(key: string): unknown {
  const vault = vaultNow();
  return vault === null ? null : all(key)[vault];
}

/** Keeps `value` for the open vault; the vaults written longest ago go first. */
export function keepHere(key: string, value: unknown): void {
  const vault = vaultNow();
  if (vault === null) return;
  const others = Object.entries(all(key)).filter(([name]) => name !== vault);
  try {
    localStorage.setItem(key, JSON.stringify(Object.fromEntries([...others.slice(-(MOST_VAULTS - 1)), [vault, value]])));
  } catch {
    // Storage is full or off.
  }
}
