// What is being read aloud now. The window's start needs only this; the
// player (player.ts) loads when reading starts.

import { create } from "zustand";

export interface AloudState {
  status: "off" | "playing" | "paused";
  /** Which sentence, from 0, and how many there are. */
  at: number;
  count: number;
  /** What is read: the page's title, or the slide. */
  label: string;
  /** The deck whose notes are read, by its path; empty for a page. */
  deck: string;
}

export const NOT_READING: AloudState = { status: "off", at: 0, count: 0, label: "", deck: "" };
export const useAloud = create<AloudState>(() => NOT_READING);

/** The speeds offered; 1 is the voice's own. */
export const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;
export const aloudRate = (value: unknown): number => (RATES.includes(value as (typeof RATES)[number]) ? (value as number) : 1);
export const rateLabel = (rate: number): string => `${rate}×`;
