// What the viewer knows of a note without its text: enough for every list,
// for links, for the journal and for tasks.

import { dayOfStamp, isDay, momentOf } from "./dates";
import { extract, type NoteLink, type NoteTask } from "./extract";
import { splitNote } from "./frontmatter";
import { kindOf, nameOf, projectOf, type NoteKind } from "./paths";
import { isMap, textOf, textsOf, type Yaml } from "./yaml";

export interface NoteInfo {
  path: string;
  /** The hash of the file this was read from. */
  sha: string;
  id: string;
  title: string;
  kind: NoteKind;
  /** The project's folder, or "". */
  project: string;
  tags: string[];
  icon: string;
  cover: string;
  /** The id of the page it lies under, or "". */
  parent: string;
  /** Ids of its sub-pages in their order. */
  order: string[];
  created: string;
  updated: string;
  /** Tag properties that are text, a number or a list, as read. */
  props: Record<string, string | string[]>;
  /** The web address it was kept from, or "". */
  url: string;
  /** The page draws itself from its own code, which only the desktop app runs. */
  smart: boolean;
  /** For a journal line captured on the web: the day it is meant for. */
  journal: string;
  excerpt: string;
  links: NoteLink[];
  tasks: NoteTask[];
}

/** Reads a note. Also gives its body and its headings, which the search index takes. */
export function readNote(path: string, sha: string, text: string): { info: NoteInfo; body: string; headings: string[] } {
  const { front, body } = splitNote(text);
  const ownTitle = textOf(front.title);
  const title = ownTitle || nameOf(path);
  const found = extract(body, ownTitle);
  const kind = kindOf(path);
  // Only a capture says so. In any other note the key is the person's own.
  const journal = path.startsWith("inbox/web/") && textOf(front.capture) === "web" ? textOf(front.journal) : "";
  const props: NoteInfo["props"] = {};
  if (isMap(front.props)) for (const [key, value] of Object.entries(front.props)) if (value !== null) props[key] = plain(value);
  const info: NoteInfo = {
    path,
    sha,
    id: textOf(front.id),
    title,
    kind: kind === "template" ? kind : textOf(front.type) || kind,
    project: projectOf(path),
    tags: textsOf(front.tags).map((tag) => tag.replace(/^#/, "")),
    icon: textOf(front.icon),
    cover: textOf(front.cover),
    parent: textOf(front.parent),
    order: textsOf(front.children_order),
    created: textOf(front.created),
    updated: textOf(front.updated),
    props,
    url: textOf(front.url) || textOf(isMap(front.props) ? front.props.url : null),
    smart: textOf(front.layout) === "smart",
    journal: isDay(journal) ? journal : "",
    excerpt: found.excerpt,
    links: found.links,
    tasks: found.tasks,
  };
  return { info, body, headings: found.headings };
}

/** The language a note names in its head (`language: da`); none when it names none, or something that is no language. */
export function languageOf(text: string): string | undefined {
  const tag = textOf(splitNote(text).front.language).trim();
  return /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(tag) ? tag : undefined;
}

const plain = (value: Yaml): string | string[] => (Array.isArray(value) ? textsOf(value) : textOf(value));

/** When a note was last changed, to sort by: the moment, or 0 when it does not say. */
export const changedAt = (note: NoteInfo): number => momentOf(note.updated) || momentOf(note.created);

/** The day a note was last changed, or null when it does not say. */
export const changedDay = (note: NoteInfo): string | null => dayOfStamp(note.updated) ?? dayOfStamp(note.created);

export const isArchived = (note: NoteInfo): boolean => String(note.props.archived ?? "").toLowerCase() === "true";

/** The day a journal note is of: its file's name. */
export function journalDay(note: NoteInfo): string {
  const name = nameOf(note.path);
  return isDay(name) ? name : "";
}
