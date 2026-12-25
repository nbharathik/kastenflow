// The filters of the Slides page: which decks they leave, what there is to choose from, and each chosen one in a word or two.

import type { DeckInfo } from "../../lib/vault/types";
import type { ProjectChoice } from "./deck-menu";
import { inProject } from "./home-prefs";

export interface DeckFilters {
  /** A project's folder; `""` for the decks in none. */
  project: string | null;
  /** A design by its name, as the deck itself says it. */
  design: string | null;
  /** The year the deck was last edited in. */
  year: number | null;
  /** Whether the talk was given. */
  given: boolean | null;
}

export type FilterKey = keyof DeckFilters;

export const NO_FILTERS: DeckFilters = { project: null, design: null, year: null, given: null };

/** When a deck's talk was given, by the deck's path; null when it was not. */
export type GivenAt = (path: string) => number | null | undefined;

/** What is known of the decks beside their list. */
export interface DeckFacts {
  /** Each deck's design, by path, as far as they were read. */
  designs: ReadonlyMap<string, string>;
  given?: GivenAt | undefined;
}

export const yearOf = (deck: DeckInfo): number => new Date(deck.modified).getFullYear();

export const anyFilter = (filters: DeckFilters): boolean => Object.values(filters).some((value) => value !== null);

/** The decks that every chosen filter leaves. */
export function throughFilters(list: readonly DeckInfo[], filters: DeckFilters, { designs, given }: DeckFacts): DeckInfo[] {
  const { project, design, year } = filters;
  return inProject(list, project).filter(
    (deck) =>
      (design === null || designs.get(deck.path) === design) &&
      (year === null || yearOf(deck) === year) &&
      (filters.given === null || !given || (typeof given(deck.path) === "number") === filters.given),
  );
}

/** What can be chosen: only what some deck is. */
export interface FilterChoices {
  projects: readonly ProjectChoice[];
  designs: readonly string[];
  /** The latest first. */
  years: readonly number[];
  /** Whether it is known which talks were given. */
  given: boolean;
}

export function choicesFor(list: readonly DeckInfo[], titles: ReadonlyMap<string, string>, { designs, given }: DeckFacts): FilterChoices {
  const paths = new Set(list.map((deck) => deck.path));
  const projects = [...new Set(list.flatMap((deck) => (deck.project ? [deck.project] : [])))].map((key) => ({ key, title: titles.get(key) ?? key }));
  return {
    projects: projects.sort((a, b) => a.title.localeCompare(b.title)),
    designs: [...new Set([...designs].flatMap(([path, name]) => (paths.has(path) ? [name] : [])))].sort((a, b) => a.localeCompare(b)),
    years: [...new Set(list.map(yearOf))].sort((a, b) => b - a),
    given: given !== undefined,
  };
}

/** The filters without those that can fit no deck any more: a project that has none left is no filter. `designsRead` is whether every deck's design is known. */
export function stillThere(filters: DeckFilters, choices: FilterChoices, designsRead: boolean): DeckFilters {
  const { project, design, year, given } = filters;
  const next: DeckFilters = {
    project: project && !choices.projects.some(({ key }) => key === project) ? null : project,
    design: design !== null && designsRead && !choices.designs.includes(design) ? null : design,
    year: year !== null && !choices.years.includes(year) ? null : year,
    given: choices.given ? given : null,
  };
  return (Object.keys(next) as FilterKey[]).every((key) => next[key] === filters[key]) ? filters : next;
}

/** Each chosen filter in a word or two, in the order of the menu. */
export function filterWords(filters: DeckFilters, choices: FilterChoices): { key: FilterKey; words: string }[] {
  const { project, design, year, given } = filters;
  return [
    ...(project !== null ? [{ key: "project" as const, words: project === "" ? "Not in a project" : (choices.projects.find(({ key }) => key === project)?.title ?? project) }] : []),
    ...(design !== null ? [{ key: "design" as const, words: design }] : []),
    ...(year !== null ? [{ key: "year" as const, words: `Edited in ${year}` }] : []),
    ...(given !== null ? [{ key: "given" as const, words: given ? "Talk given" : "Talk not given" }] : []),
  ];
}
