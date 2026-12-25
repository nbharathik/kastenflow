// How terminals look and start on this computer: the size of their words,
// the mode for screen readers, and whether agents start in a copy.

import { create } from "zustand";

export const FONT = { min: 11, max: 20, usual: 13 };

export interface TerminalPrefs {
  fontSize: number;
  /** Tells a screen reader the lines as they come. */
  screenReader: boolean;
  /** Agents start in a copy of the vault. */
  safe: boolean;
}

const USUAL: TerminalPrefs = { fontSize: FONT.usual, screenReader: false, safe: false };
const KEY = "kasten.terminal";

export const clampFont = (size: unknown): number => (typeof size === "number" && Number.isFinite(size) ? Math.min(FONT.max, Math.max(FONT.min, Math.round(size))) : FONT.usual);

function load(): TerminalPrefs {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Record<keyof TerminalPrefs, unknown>> | null;
    return { fontSize: clampFont(saved?.fontSize), screenReader: saved?.screenReader === true, safe: saved?.safe === true };
  } catch {
    return USUAL;
  }
}

export const useTerminalPrefs = create<TerminalPrefs & { set(patch: Partial<TerminalPrefs>): void }>()((set, get) => ({
  ...load(),
  set(patch) {
    const { fontSize, screenReader, safe } = { ...get(), ...patch };
    const next: TerminalPrefs = { fontSize: clampFont(fontSize), screenReader, safe };
    set(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Not kept; it holds until the window closes.
    }
  },
}));

/** One step larger (1) or smaller (-1), or back to the usual size (0). */
export function stepFont(step: -1 | 0 | 1): void {
  const { fontSize, set } = useTerminalPrefs.getState();
  set({ fontSize: step === 0 ? FONT.usual : fontSize + step });
}
