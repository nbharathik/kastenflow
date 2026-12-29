// Skills as the app shows them, read from the notes it has: pages tagged
// `#skill`, each with a kind, what it is for, whether it is on and, in one
// line, when to use it. There is no second list: a change to the page is a
// change to the skill. The core reads the same (kasten-core skills.rs).

import type { SkillKind } from "../../lib/vault/project-types";
import type { NoteMeta } from "../../lib/vault/types";
import { titleOf } from "../workspace/names";

export const SKILL_TAG = "skill";
/** The property that says when to use a skill. */
export const WHEN = "When to use";

export interface Skill {
  path: string;
  title: string;
  kind: SkillKind;
  /** pages, slides, boards, diagrams; empty is for anything. */
  for: string[];
  /** When to use it, else the first line of its text. */
  about: string;
  on: boolean;
  modified: number;
  words: number;
}

/** The groups of the list, in plain words, in the order shown. */
export const KINDS: readonly { id: SkillKind; name: string; short: string }[] = [
  { id: "skill", name: "How to do things", short: "How to do something" },
  { id: "style", name: "How it should look and sound", short: "How it should look or sound" },
  { id: "memory", name: "What to remember about me", short: "Something about me" },
];

/** What a skill can be for. "any" is not among them: it means none was picked. */
export const PLACES = ["pages", "slides", "boards", "diagrams"] as const;
export type PlaceFor = (typeof PLACES)[number];
export const PLACE_NAMES: Record<PlaceFor, string> = { pages: "Pages", slides: "Slides", boards: "Whiteboards", diagrams: "Diagrams" };

export const isSkill = (note: Pick<NoteMeta, "tags" | "kind">): boolean => note.kind !== "template" && note.tags.some((t) => t.toLowerCase() === SKILL_TAG);

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** On unless its status says something else than active: what is not known counts as off. */
export function isOn(note: Pick<NoteMeta, "props">): boolean {
  const { Status: status } = note.props;
  return status === undefined || status === null || (typeof status === "string" && ["", "active"].includes(status.trim().toLowerCase()));
}

function placesOf(value: unknown): string[] {
  const list = (Array.isArray(value) ? value : [value]).map(text).filter(Boolean);
  return list.some((p) => p.toLowerCase() === "any") ? [] : list;
}

const MOST_ABOUT = 200;

export function skillOf(note: NoteMeta): Skill {
  const kind = text(note.props.Kind).toLowerCase();
  const about = text(note.props[WHEN]) || (note.excerpt.split("\n").find((line) => line.trim()) ?? "").trim();
  return {
    path: note.path,
    title: titleOf(note),
    kind: kind === "style" || kind === "memory" ? kind : "skill",
    for: placesOf(note.props.For),
    about: about.length > MOST_ABOUT ? `${about.slice(0, MOST_ABOUT).trimEnd()}…` : about,
    on: isOn(note),
    modified: note.modified,
    words: note.words,
  };
}

/** Every skill, by title. */
export const skillsOf = (notes: readonly NoteMeta[]): Skill[] =>
  notes
    .filter(isSkill)
    .map(skillOf)
    .sort((a, b) => a.title.localeCompare(b.title));

/** Those that are for `place` (what is for anything is for it too) and hold every word typed. */
export function filterSkills(skills: readonly Skill[], place: PlaceFor | "all", query: string): Skill[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return skills.filter((s) => {
    if (place !== "all" && s.for.length > 0 && !s.for.includes(place)) return false;
    const all = `${s.title} ${s.about}`.toLowerCase();
    return words.every((w) => all.includes(w));
  });
}

/** "Pages, Slides", or "Anything". */
export const forWords = (places: readonly string[]): string => (places.length === 0 ? "Anything" : places.map((p) => PLACE_NAMES[p as PlaceFor] ?? p).join(", "));

/** `title`, or with a number behind it where a skill has that name. */
export function freeTitle(title: string, skills: readonly Pick<Skill, "title">[]): string {
  const taken = new Set(skills.map((s) => s.title.toLowerCase()));
  let name = title;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${title} ${n}`;
  return name;
}
