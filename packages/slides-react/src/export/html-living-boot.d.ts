import type { LivingStep } from "./html-living.tsx";

/** What an animation does when its slide comes to a step; null when it goes on as it is. */
export function moveOf(before: Pick<LivingStep, "show" | "last"> | null, now: Pick<LivingStep, "show" | "last">, move: { arrived: boolean; step: number; from: number }): "play" | "end" | "resume" | null;
