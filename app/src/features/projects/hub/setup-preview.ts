// What a project setup would make, in words, from the plan the core works out
// without writing anything. Pure.

import type { SetupPlan } from "../../../lib/vault/project-types";

export interface PlanText {
  /** Names (no folder, no extension) of what it makes, by kind. */
  pages: string[];
  boards: string[];
  decks: string[];
  diagrams: string[];
  databases: string[];
  /** Files that are there already and stay as they are. */
  kept: number;
  /** One sentence: "2 pages, 1 deck and 1 property on the project page." */
  sentence: string;
}

/** A file is named after its title, with a line for each space. */
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "").replaceAll("-", " ");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function describePlan(plan: SetupPlan): PlanText {
  const mine = plan.create.filter((path) => path !== plan.projectPath);
  const ends = (ext: string) => mine.filter((p) => p.endsWith(ext)).map(nameOf);
  const pages = ends(".md");
  const boards = ends(".canvas");
  const decks = ends(".deck");
  // Its picture comes with it and is not named.
  const diagrams = ends(".drawio");
  const databases = ends(".yaml");
  const parts = [
    pages.length ? plural(pages.length, "page") : "",
    boards.length ? plural(boards.length, "whiteboard") : "",
    decks.length ? plural(decks.length, "deck") : "",
    diagrams.length ? plural(diagrams.length, "diagram") : "",
    databases.length ? plural(databases.length, "tag database") : "",
    // The page is there already: it only gains what it lacks.
    plan.create.includes(plan.projectPath) && plan.props.length ? `${plural(plan.props.length, "property", "properties")} on the project page` : "",
  ].filter(Boolean);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : (parts[0] ?? "");
  const sentence = parts.length === 0 ? "Nothing: everything it makes is there already." : `${list}.`;
  return { pages, boards, decks, diagrams, databases, kept: plan.keep.length, sentence };
}
