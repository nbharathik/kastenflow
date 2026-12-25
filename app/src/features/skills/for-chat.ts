// The skills a person can pick by hand, for the chat's "/" menu and the menu
// on picked text, and the words that ask for one. Only skills that are on: one
// that is switched off is never listed or sent.

import type { NoteMeta } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { skillsOf, type Skill } from "./model";

/** The skills that are on, by title; the ones for `place` (slides, say) first. */
export function activeSkills(place?: string, notes: readonly NoteMeta[] = useWorkspace.getState().notes): Skill[] {
  const on = skillsOf(notes).filter((s) => s.on);
  return place ? [...on.filter((s) => s.for.includes(place)), ...on.filter((s) => !s.for.includes(place))] : on;
}

/** The start of a message that asks for `skill`. The assistant reads its text itself, so it follows the page as it is by then. */
export const askWith = (skill: Pick<Skill, "title">): string => `Use my skill “${skill.title}”: `;

/** A message that asks for `skill` on a picked passage. */
export const askWithPassage = (skill: Pick<Skill, "title">, passage: string): string =>
  `Use my skill “${skill.title}” on this passage:\n\n${passage
    .trim()
    .split("\n")
    .map((line) => `> ${line}`.trimEnd())
    .join("\n")}`;
