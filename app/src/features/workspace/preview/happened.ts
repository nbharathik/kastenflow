// What happened between two days in the browser preview (the core's
// `happened`), read from the versions kept of each note. A note without
// versions is placed by the days its own frontmatter names, and has no ticks
// and no agents then. Nothing is written.

import { addDays, dateOf, dayOf, isDay, isoDay, momentOf } from "../../../lib/dates";
import type { Happened, HappenedAsk, HappenedBy, HappenedPage, HappenedProject, HappenedTodo } from "../../../lib/vault/happened-types";
import type { NoteMeta } from "../../../lib/vault/types";
import { setFrontmatterKey } from "../../pages/page/page-meta";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { undoneIds } from "./agent-sessions";
import { markedDone, ticksIn } from "./happened-ticks";
import { deckHead } from "./memory-decks";
import { boardTitle, readCanvas } from "./memory-extras";
import { metaFor } from "./note-meta";
import type { Stored, Version } from "./stored";

/** A page of at most this many words is one begun, no more. */
const FEW_WORDS = 12;
/** How far back a page left lying is still brought up, in days. */
const BEGUN_DAYS = 30;
/** The most of those that are told. */
const MOST_BEGUN = 20;
/** Keys every save writes, or that other pages' changes write: alone they are no change. */
const STAMPS = ["updated", "modified", "children_order", "last_edited"];
/** What is no work of these days: forms, and talks kept. */
const NOT_TOLD = ["template", "chat"];

type Span = Pick<Happened, "from" | "to">;
type Subject = Pick<HappenedPage, "path" | "title" | "icon" | "kind" | "project" | "words">;

const dayAt = (millis: number) => isoDay(new Date(millis));
const isTemplate = (path: string) => path.startsWith("templates/");
const projectOf = (path: string) => /^projects\/([^/]+)\/./.exec(path)?.[1] ?? null;

/** The first and the last day `ask` means. */
export function spanOf(ask: HappenedAsk, notes: readonly NoteMeta[], now: number): Span {
  const to = ask.to ?? dayAt(now);
  if (!isDay(to)) throw new Error(`Not a day: ${to}`);
  const week = addDays(to, -6);
  if (ask.since === "day") return { from: to, to };
  if (ask.since === "week") return { from: week, to };
  if (ask.since === "review") {
    const last = dayOf(notes.find((n) => n.kind === "project" && n.project === ask.project)?.props.last_review);
    return { from: last && last <= to ? last : week, to };
  }
  if (!isDay(ask.since)) throw new Error(`Not a day: ${ask.since}`);
  if (ask.since > to) throw new Error(`${ask.since} is after ${to}`);
  return { from: ask.since, to };
}

/** What of `text` counts as said: without the stamps, blank lines and spaces at a line's end. */
function lasting(path: string, text: string): string {
  if (!path.endsWith(".md")) return text;
  const { prefix, body } = splitFrontmatter(text);
  const front = STAMPS.reduce((was, key) => (was.includes(key) ? setFrontmatterKey(was, key, null) : was), prefix);
  return front + linesOf(body);
}

const linesOf = (body: string) =>
  body
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(Boolean)
    .join("\n");

interface Change {
  /** The text these days began with: null for none yet, undefined when it is not kept. */
  before: string | null | undefined;
  /** The versions of these days, oldest first. */
  versions: Version[];
  /** Those among them that changed something and still stand. */
  standing: Version[];
  end: string;
}

/** What `list`'s versions did to `path` in these days; null when it ends as it began, or nobody worked on it: a link rewritten as another page was renamed is no work on this one. */
function changeIn(path: string, list: readonly Version[], span: Span, isNew: boolean, undone: ReadonlySet<string>): Change | null {
  const within = (v: Version) => {
    const day = dayAt(v.time);
    return day >= span.from && day <= span.to && v.text !== null;
  };
  const first = list.findIndex(within);
  if (first < 0) return null;
  const textBefore = (i: number) => {
    const { before } = list[i]!;
    return before !== undefined ? before : i > 0 ? list[i - 1]!.text : undefined;
  };
  const versions = list.filter(within);
  const end = versions[versions.length - 1]!.text!;
  const before = isNew ? null : textBefore(first);
  const bare = (text: string) => lasting(path, text);
  if (typeof before === "string" && bare(before) === bare(end)) return null;
  const standing = list.filter((v, i) => {
    if (!within(v) || v.undoes || v.followed || undone.has(v.id)) return false;
    const was = textBefore(i);
    return typeof was !== "string" || bare(was) !== bare(v.text!);
  });
  return standing.length > 0 ? { before, versions, standing, end } : null;
}

/** Who wrote `versions`: a version with a session is an agent's. */
function writers(versions: readonly Version[]): { by: HappenedBy; agents: string[] } {
  const agents = [...new Set(versions.flatMap((v) => (v.session ? [v.client ?? "agent"] : [])))];
  const person = versions.some((v) => !v.session);
  return { by: agents.length === 0 ? "you" : person ? "both" : "agent", agents };
}

/** Text, or only the properties or the name when the words stayed. */
function whatOf(path: string, change: Change): HappenedPage["what"] {
  if (typeof change.before !== "string" || !path.endsWith(".md")) return "text";
  if (linesOf(splitFrontmatter(change.before).body) !== linesOf(splitFrontmatter(change.end).body)) return "text";
  return change.standing.some((v) => /^(?:rename|move):/.test(v.summary)) ? "moved" : "properties";
}

function pageOf(subject: Subject, change: Change): HappenedPage {
  const last = change.standing[change.standing.length - 1]!;
  return { ...subject, at: last.time, day: dayAt(last.time), ...writers(change.standing), commit: last.id, what: whatOf(subject.path, change) };
}

/** A page placed by a stamp of its own, as no version says more. */
function stampedPage(subject: Subject, stamp: string): HappenedPage {
  const day = dayOf(stamp)!;
  return { ...subject, at: momentOf(stamp) ?? dateOf(day).getTime(), day, by: "you", agents: [], commit: null, what: "text" };
}

const subjectOf = ({ path, title, icon, kind, project, words }: NoteMeta): Subject => ({ path, title, icon, kind, project, words });

/** A note placed by the days it names itself, as no version of these days tells of it; null when it names none of them. */
function byItsDays(note: NoteMeta, within: (day: string | null) => boolean): { page: HappenedPage; made: boolean } | null {
  if (note.kind === "project") return null;
  if (note.kind === "journal") {
    const day = journalDay(note.path);
    return day && within(day) && note.words > 0 ? { page: { ...stampedPage(subjectOf(note), day), at: note.modified }, made: false } : null;
  }
  if (within(dayOf(note.created))) return { page: stampedPage(subjectOf(note), note.created!), made: true };
  if (within(dayOf(note.updated))) return { page: stampedPage(subjectOf(note), note.updated!), made: false };
  return null;
}

/** The day a journal file is named after. */
const journalDay = (path: string) => /(\d{4}-\d{2}-\d{2})\.md$/.exec(path)?.[1] ?? null;

/** Boards and decks with versions: the preview keeps those of agents. */
function otherSubjects(data: Stored): Subject[] {
  const nameOf = (path: string, title: () => string | null | undefined) => {
    const stem = path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "");
    try {
      return title()?.trim() || stem;
    } catch {
      return stem;
    }
  };
  return Object.keys(data.versions ?? {}).flatMap((path): Subject[] => {
    const facts = { path, icon: null, project: projectOf(path), words: 0 };
    const board = data.boards?.[path];
    if (board !== undefined) return [{ ...facts, kind: "board", title: nameOf(path, () => boardTitle(path, readCanvas(board))) }];
    const deck = data.decks?.[path];
    if (deck !== undefined) return [{ ...facts, kind: "deck", title: nameOf(path, () => deckHead(deck).title) }];
    return [];
  });
}

/** How a project moved on, a few words each, from its page before and now. */
function movesOf(path: string, change: Change, notes: readonly NoteMeta[]): string[] {
  if (change.before === null) return ["Started"];
  if (change.before === undefined) return [];
  const was = metaFor(path, change.before, 0).props;
  const now = metaFor(path, change.end, 0).props;
  const word = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const out: string[] = [];
  // A project with no status is an active one.
  for (const [key, name, usual] of [["status", "Status", "Active"], ["health", "Health", ""]] as const) {
    const [a, b] = [word(was[key]) || usual, word(now[key]) || usual];
    if (a !== b) out.push(a && b ? `${name}: ${a} to ${b}` : b ? `${name}: ${b}` : `${name}: no longer ${a}`);
  }
  const next = word(now.next_action);
  const task = next && next !== word(was.next_action) ? notes.find((n) => n.id === next) : undefined;
  if (task) out.push(`Next: ${task.title}`);
  if (word(now.last_review) && word(now.last_review) !== word(was.last_review)) out.push("Reviewed");
  return out;
}

/** The day a trash folder's stamp names: 20260924T080000Z, numbered when two fell together. */
function trashDay(when: string): string | null {
  const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/.exec(when);
  return m ? dayOf(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`) : null;
}

/** Pictures, embeds, tables and code say something without a word. */
const holdsMore = (body: string) => ["![", "```", "|", "<", "$$"].some((mark) => body.includes(mark));

/** Pages begun and left: a few words, nothing filed under them, and not touched on the last day. */
function begunIn(data: Stored, notes: readonly NoteMeta[], to: string): HappenedPage[] {
  const parents = new Set(notes.flatMap((n) => (n.parent ? [n.parent] : [])));
  const since = addDays(to, -BEGUN_DAYS);
  return notes
    .filter((n) => n.kind === "page" && n.words <= FEW_WORDS && n.tags.length === 0 && Object.keys(n.props).length === 0 && !(n.id && parents.has(n.id)))
    .filter((n) => (dayOf(n.created) ?? "") >= since && !holdsMore(splitFrontmatter(data.files[n.path]!.text).body))
    .map((n) => stampedPage(subjectOf(n), dayOf(n.updated) ? n.updated! : n.created!))
    .filter((page) => page.day < to)
    .sort(newest)
    .slice(0, MOST_BEGUN);
}

const newest = (a: { at: number; path: string }, b: { at: number; path: string }) => b.at - a.at || a.path.localeCompare(b.path);

/** The folder of the project called `name`, by its folder or its title. */
function projectNamed(notes: readonly NoteMeta[], name: string): string {
  const homes = notes.filter((n) => n.kind === "project" && n.project);
  const found = homes.find((n) => n.project === name) ?? homes.find((n) => n.title.toLowerCase() === name.toLowerCase());
  if (!found) throw new Error(`No project called ${name}`);
  return found.project!;
}

/** What happened in the preview's vault in the days `ask` means. `all` are its notes as they are now. */
export function happenedIn(data: Stored, all: readonly NoteMeta[], ask: HappenedAsk, now: number): Happened {
  const named = ask.project?.trim();
  const project = named ? projectNamed(all, named) : null;
  const span = spanOf({ ...ask, project }, all, now);
  const versions = data.versions ?? {};
  const undone = undoneIds(versions);
  const within = (day: string | null) => day !== null && day >= span.from && day <= span.to;
  const mine = (folder: string | null) => !project || folder === project;
  const notes = all.filter((n) => !NOT_TOLD.includes(n.kind) && !isTemplate(n.path) && !n.path.startsWith(".") && mine(n.project));

  const written: HappenedPage[] = [];
  const changed: HappenedPage[] = [];
  const journal: HappenedPage[] = [];
  const done: HappenedTodo[] = [];
  const moves = new Map<string, string[]>();
  const wrote = new Map<string, Set<string>>();
  const note = (page: HappenedPage) => {
    for (const client of page.agents) wrote.set(client, (wrote.get(client) ?? new Set()).add(page.path));
    return page;
  };

  for (const n of notes) {
    const list = versions[n.path] ?? [];
    // Its own stamp says when a page was made: one that came back from the trash is not new.
    const made = dayOf(n.created) ?? (list[0]?.summary.startsWith("create:") ? dayAt(list[0].time) : null);
    const isNew = within(made);
    const change = changeIn(n.path, list, span, isNew, undone);
    if (!change) {
      // With versions, only its making can lie outside of them.
      const outside = list.length === 0 || (isNew && dayAt(list[0]!.time) > span.to);
      const placed = outside ? byItsDays(n, within) : null;
      if (placed) (n.kind === "journal" ? journal : placed.made ? written : changed).push(placed.page);
      continue;
    }

    // Where the text before is not kept, only what came after its first version can be told.
    const start = change.before === undefined ? change.versions[0]!.text! : (change.before ?? "");
    const row = (words: string, v: Version, task: boolean) => done.push({ text: words, path: n.path, title: n.title, project: n.project, day: dayAt(v.time), at: v.time, agent: v.session ? (v.client ?? "agent") : null, commit: v.id, task });
    for (const tick of ticksIn(start, change.versions)) row(tick.text, tick.version, false);
    const marked = n.tags.some((t) => t.toLowerCase() === "task") ? markedDone(n.path, start, change.versions) : null;
    if (marked) row(n.title, marked, true);

    const page = pageOf(subjectOf(n), change);
    if (n.kind === "project" && n.project) {
      const said = movesOf(n.path, change, all);
      if (said.length > 0) moves.set(n.project, said);
      // Its properties are said in words with the project; its text is a page like any other.
      if (isNew || page.what === "properties") {
        note(page);
        continue;
      }
    }
    if (n.kind === "journal") {
      // A day only opened holds nothing, or what its template put there.
      const opened = change.versions.find((v) => v.summary.startsWith("create:"))?.text;
      if (n.words === 0 || (typeof opened === "string" && lasting(n.path, opened) === lasting(n.path, change.end))) continue;
      const about = journalDay(n.path);
      if (about && within(about)) {
        journal.push(note({ ...page, day: about }));
        continue;
      }
    }
    (isNew ? written : changed).push(note(page));
  }

  for (const subject of otherSubjects(data)) {
    if (!mine(subject.project)) continue;
    const change = changeIn(subject.path, versions[subject.path]!, span, false, undone);
    if (change) (change.before === null ? written : changed).push(note(pageOf(subject, change)));
  }

  const count = (rows: readonly { project: string | null }[], folder: string) => rows.filter((r) => r.project === folder).length;
  const folders = new Set([...written, ...changed, ...journal, ...done].flatMap((r) => (r.project ? [r.project] : [])).concat([...moves.keys()]));
  const projects = [...folders].map((folder): HappenedProject => {
    const home = all.find((n) => n.kind === "project" && n.project === folder);
    return {
      folder,
      path: home?.path ?? `projects/${folder}/_project.md`,
      title: home?.title ?? folder,
      icon: home?.icon ?? null,
      written: count(written, folder),
      changed: count(changed, folder) + count(journal, folder),
      done: count(done, folder),
      moves: moves.get(folder) ?? [],
    };
  });
  const clients = new Set([...wrote.keys(), ...done.flatMap((d) => (d.agent ? [d.agent] : []))]);

  return {
    ...span,
    project,
    written: written.sort(newest),
    changed: changed.sort(newest),
    journal: journal.sort((a, b) => b.day.localeCompare(a.day) || a.path.localeCompare(b.path)),
    done: done.sort(newest),
    projects: projects.sort((a, b) => a.title.localeCompare(b.title)),
    agents: [...clients].sort().map((client) => ({ client, paths: [...(wrote.get(client) ?? [])].sort(), done: done.filter((d) => d.agent === client).length })),
    begun: begunIn(data, notes, span.to),
    trashed: Object.values(data.trash).filter((t) => /\.(?:md|canvas|deck|drawio)$/.test(t.original) && !isTemplate(t.original) && mine(projectOf(t.original)) && within(trashDay(t.when))).length,
    history: Object.values(versions).some((list) => list.length > 0),
  };
}
