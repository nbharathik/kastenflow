// What a person chooses in the export window, and which pages go in: kept for the next time, with a start that fits where they are.

import type { NoteMeta } from "../../../lib/vault/types";
import { titleOf } from "../../workspace/names";
import { childrenOf, noteAt } from "../../workspace/tree";
import { readingOrder } from "../collect";
import type { ExportChoices, ExportSet, PageFormat, Paper } from "../types";

export const FORMATS: readonly { value: PageFormat; label: string; about: string; save: string }[] = [
  { value: "pdf", label: "PDF", about: "To print or send", save: "Save PDF" },
  { value: "word", label: "Word", about: "To go on writing", save: "Save Word file" },
  { value: "html", label: "Web page", about: "Opens in any browser", save: "Save web page" },
  { value: "markdown", label: "Markdown", about: "Plain text for other apps", save: "Save Markdown" },
];

/** Where paper is Letter; it is A4 everywhere else. */
const LETTER = /-(?:US|CA|MX)\b/i;

export const usualPaper = (locale = typeof navigator === "undefined" ? "" : navigator.language): Paper => (LETTER.test(locale) ? "letter" : "a4");

/** What was chosen last; anything missing or unknown is the usual. */
export function choicesOf(saved: Readonly<Record<string, unknown>> | null, locale?: string): ExportChoices {
  const { format, theme, paper, comments, facts } = saved ?? {};
  return {
    format: FORMATS.find((f) => f.value === format)?.value ?? "pdf",
    theme: theme === "dark" ? "dark" : "light",
    paper: paper === "a4" || paper === "letter" ? paper : usualPaper(locale),
    comments: comments === true,
    facts: facts !== false,
  };
}

export const hasTheme = (format: PageFormat): boolean => format === "pdf" || format === "html";
export const hasPaper = (format: PageFormat): boolean => format === "pdf" || format === "word";

/** The choices as the writers get them: a Word file and Markdown are never dark, whatever was chosen for the others. */
export const written = (choices: ExportChoices): ExportChoices => (hasTheme(choices.format) ? choices : { ...choices, theme: "light" });

/** Pages are read with their comments and properties, so ticking them on and off reads nothing again. */
export function chosen(set: ExportSet, { comments, facts }: ExportChoices): ExportSet {
  if (comments && facts) return set;
  return { ...set, docs: set.docs.map((doc) => ({ ...doc, comments: comments ? doc.comments : [], facts: facts ? doc.facts : [] })) };
}

/** How much goes in: the page alone, with the pages below it, or all of its project. */
export type Scope = "page" | "below" | "project";

export interface Pages {
  scope: Scope;
  label: string;
  /** What the file is called. */
  title: string;
  list: { path: string; depth: number }[];
}

function below(notes: readonly NoteMeta[], note: NoteMeta): Pages["list"] {
  const list: Pages["list"] = [];
  const seen = new Set<string>();
  const add = (at: NoteMeta, depth: number): void => {
    if (seen.has(at.path)) return;
    seen.add(at.path);
    list.push({ path: at.path, depth });
    for (const child of childrenOf(notes, at)) add(child, depth + 1);
  };
  add(note, 0);
  return list;
}

/** What can be exported from the page at `path`, the page alone first. A choice that would hold the same pages is left out. */
export function pagesFrom(notes: readonly NoteMeta[], path: string): Pages[] {
  const note = noteAt(notes, path);
  if (!note) return [];
  const title = titleOf(note);
  const out: Pages[] = [{ scope: "page", label: "This page", title, list: [{ path, depth: 0 }] }];
  if (note.kind !== "project") {
    const list = below(notes, note);
    if (list.length > 1) out.push({ scope: "below", label: `This page and its sub-pages (${list.length})`, title, list });
  }
  const project = note.project ? notes.find((n) => n.kind === "project" && n.project === note.project) : undefined;
  if (project) {
    const list = readingOrder(notes, project).map(({ note: at, depth }) => ({ path: at.path, depth }));
    if (list.length > 1) out.push({ scope: "project", label: `The whole project (${list.length} pages)`, title: titleOf(project), list });
  }
  return out;
}
