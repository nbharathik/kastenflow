// What a list says about an animation: how long it is, and where it is shown.

import type { AssetUsage } from "../../../lib/vault/asset-types";
import type { StepInfo } from "@kasten-slides/animation/file";

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** "8 s", "1 min 5 s"; nothing for one that takes no time. */
export function secondsWords(seconds: number): string {
  const all = Math.round(seconds);
  if (all < 1) return seconds > 0 ? "1 s" : "";
  const [minutes, rest] = [Math.floor(all / 60), all % 60];
  return [minutes > 0 && `${minutes} min`, rest > 0 && `${rest} s`].filter(Boolean).join(" ");
}

/** "3 steps · 12 s". Steps are named only where there are several. */
export function lengthWords(steps: readonly Pick<StepInfo, "seconds">[]): string {
  const seconds = secondsWords(steps.reduce((sum, step) => sum + step.seconds, 0));
  return [steps.length > 1 && plural(steps.length, "step"), seconds].filter(Boolean).join(" · ");
}

export interface UsedPlace {
  path: string;
  title: string;
  kind: "page" | "deck" | "board" | "animation";
  /** The slides of a deck that show it. */
  slides?: number[];
}

/** Every place that shows it, pages first. */
export function placesOf(usage: AssetUsage | undefined): UsedPlace[] {
  if (!usage) return [];
  return [
    ...usage.notes.map(({ path, title }): UsedPlace => ({ path, title, kind: "page" })),
    ...usage.decks.map(({ path, title, slides }): UsedPlace => ({ path, title, kind: "deck", slides: slides.map((slide) => slide.number) })),
    ...usage.boards.map(({ path, title }): UsedPlace => ({ path, title, kind: "board" })),
    ...(usage.animations ?? []).map(({ path, title }): UsedPlace => ({ path, title, kind: "animation" })),
  ];
}

/** "2 pages, 1 deck", or that nothing shows it. */
export function usedWords(places: readonly UsedPlace[]): string {
  const count = (kind: UsedPlace["kind"]) => places.filter((place) => place.kind === kind).length;
  const parts = ([["page"], ["deck"], ["board", "whiteboard"], ["animation"]] as const).flatMap(([kind, name = kind]) => (count(kind) > 0 ? [plural(count(kind), name)] : []));
  return parts.join(", ") || "Not used yet";
}

/** Whether every word of `query` is in one of the texts. */
export function hasWords(query: string, ...texts: (string | null | undefined)[]): boolean {
  const text = texts.join("\n").toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

/** `title copy`, or `title copy 2` where the vault has that one. */
export function copyTitle(title: string, taken: readonly string[]): string {
  const base = `${title.slice(0, 180)} copy`;
  const have = new Set(taken.map((t) => t.toLowerCase()));
  for (let n = 1; ; n++) {
    const name = n === 1 ? base : `${base} ${n}`;
    if (!have.has(name.toLowerCase())) return name;
  }
}
