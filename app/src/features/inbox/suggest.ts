// Where an item of the Inbox probably belongs: up to three places, the best
// first, and the tags its like share. Worked out here, from what the vault
// holds and nothing else: a link in the item to a place, a place whose name the
// item says, its tags, and where the notes most like it are (the core's related
// notes; two must agree before they count).
//
// The names of all places are cut into words once for each state of the vault,
// so that asking about an item looks at the few places that share a word with
// it, not at every note.

import type { BoardInfo, NoteMeta, RelatedNote } from "../../lib/vault/types";
import { lineIcon } from "../../ui/glyph";
import { directoryOf, linkParts } from "../workspace/links";
import { iconOf, titleOf } from "../workspace/names";
import { nestable } from "../workspace/placing";
import { isArchived } from "../workspace/project-order";
import { noteAt, treeOf } from "../workspace/tree";

export interface Suggested {
  /** The path of the project's page, the page or the whiteboard. */
  key: string;
  title: string;
  icon: string;
  /** The project a page or a whiteboard is in, or what the place is. */
  detail: string;
  go: { kind: "move"; project: string } | { kind: "nest"; parent: string } | { kind: "board"; board: { path: string; title: string; project: string | null } };
}

export interface Home {
  places: Suggested[];
  tags: string[];
}

const PLACES = 3;
/** Notes that must agree on a place or a tag. */
const AGREE = 2;
const MAX_TAGS = 3;
/** No place is offered on less than this. */
const ENOUGH = 10;
/** As much of a long text as is looked at. */
const TEXT = 6000;

/** What each sign is worth. A link says it; a name in the title nearly does. */
const LINK = 100;
const IN_TITLE = 40;
const IN_TEXT = 14;
const SHARED = 5;
const TAGGED = 18;
const LIKE = 14;

/** Tags that say what a note is, not what it is about. */
const KIND_TAGS = new Set(["capture", "task", "idea", "note"]);
const SMALL = new Set("the a an and or of to in on for with from at by is are was be it its this that my our your new how what why when who not no as into about notes note page pages project ideas".split(" "));

/** The words of a name or a text that can tell one place from another. */
export function wordsOf(text: string): string[] {
  const found = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return [...new Set(found.filter((word) => word.length > 1 && !SMALL.has(word)))];
}

interface Spot {
  words: readonly string[];
  /** A project or a page; a whiteboard has none. */
  note: NoteMeta | null;
  board: BoardInfo | null;
}

interface PlaceIndex {
  spots: Map<string, Spot>;
  /** The places whose name has a word. */
  byWord: Map<string, string[]>;
  /** For each tag, how many notes of each project have it; "" for those in none. */
  tags: Map<string, Map<string, number>>;
}

/** A note's words last as long as the note does: one that changed is a new object. */
const wordCache = new WeakMap<NoteMeta, string[]>();
function nameWords(note: NoteMeta): string[] {
  let words = wordCache.get(note);
  if (!words) wordCache.set(note, (words = wordsOf(note.title)));
  return words;
}

const indexes = new WeakMap<readonly NoteMeta[], PlaceIndex>();

function add(index: Pick<PlaceIndex, "spots" | "byWord">, key: string, spot: Spot): void {
  index.spots.set(key, spot);
  for (const word of spot.words) {
    const keys = index.byWord.get(word);
    if (keys) keys.push(key);
    else index.byWord.set(word, [key]);
  }
}

/** The places a vault has, by the words of their names. */
export function placesOf(notes: readonly NoteMeta[]): PlaceIndex {
  const known = indexes.get(notes);
  if (known) return known;
  const { projectNote } = treeOf(notes);
  const over = new Set([...projectNote].filter(([, page]) => isArchived(page)).map(([folder]) => folder));
  const index: PlaceIndex = { spots: new Map(), byWord: new Map(), tags: new Map() };
  for (const note of notes) {
    if (note.kind === "template" || (note.project && over.has(note.project))) continue;
    const place = note.kind === "project" ? projectNote.get(note.project ?? "") === note : note.kind === "page" && !note.path.startsWith("inbox/");
    if (place) add(index, note.path, { words: nameWords(note), note, board: null });
    if (note.path.startsWith("inbox/")) continue;
    for (const tag of note.tags) {
      const key = tag.toLowerCase();
      if (KIND_TAGS.has(key)) continue;
      const counts = index.tags.get(key) ?? new Map<string, number>();
      index.tags.set(key, counts.set(note.project ?? "", (counts.get(note.project ?? "") ?? 0) + 1));
    }
  }
  indexes.set(notes, index);
  return index;
}

const boardIndexes = new WeakMap<readonly BoardInfo[], Pick<PlaceIndex, "spots" | "byWord">>();
function boardsOf(boards: readonly BoardInfo[]): Pick<PlaceIndex, "spots" | "byWord"> {
  let index = boardIndexes.get(boards);
  if (!index) {
    index = { spots: new Map(), byWord: new Map() };
    for (const board of boards) add(index, board.path, { words: wordsOf(board.title), note: null, board });
    boardIndexes.set(boards, index);
  }
  return index;
}

/** What more is known about the item than its page in the list says. */
export interface Hints {
  /** Its whole text. */
  text?: string;
  boards?: readonly BoardInfo[];
}

export function suggestHome(card: NoteMeta, similar: readonly RelatedNote[], notes: readonly NoteMeta[], { text = card.excerpt, boards = [] }: Hints = {}): Home {
  const index = placesOf(notes);
  const named = boardsOf(boards);
  const { byId, projectNote } = treeOf(notes);
  const scores = new Map<string, number>();
  const give = (key: string | undefined, worth: number) => {
    if (key && (index.spots.has(key) || named.spots.has(key))) scores.set(key, (scores.get(key) ?? 0) + worth);
  };
  const project = (folder: string) => projectNote.get(folder)?.path;
  const start = text.slice(0, TEXT);

  // What it links to: the place itself, or the project a linked note is in.
  const directory = directoryOf(notes);
  for (const [, inner] of start.matchAll(/\[\[([^[\]]+)\]\]/g)) {
    const to = directory.resolve(linkParts(inner!).target, { path: card.path, project: card.project ?? null });
    if (!to || !("note" in to)) continue;
    give(to.note.path, LINK);
    if (to.note.kind !== "project" && to.note.project) give(project(to.note.project), LINK / 2);
  }

  // The names it says.
  const inTitle = new Set([...wordsOf(titleOf(card)), ...card.tags.filter((t) => !KIND_TAGS.has(t.toLowerCase())).flatMap(wordsOf)]);
  const inText = new Set([...inTitle, ...wordsOf(start)]);
  const seen = new Set<string>();
  for (const word of inText) for (const { byWord } of [index, named]) for (const key of byWord.get(word) ?? []) seen.add(key);
  for (const key of seen) {
    const { words } = (index.spots.get(key) ?? named.spots.get(key))!;
    const title = words.filter((word) => inTitle.has(word)).length;
    const all = words.filter((word) => inText.has(word)).length;
    // A short word alone says little in a long text.
    const telling = words.length > 1 || words[0]!.length > 3;
    if (title === words.length) give(key, IN_TITLE + words.length);
    else if (all === words.length && telling) give(key, IN_TEXT + 4 * words.length);
    else if (title > 0 || all > 1) give(key, SHARED * title + 2 * (all - title));
  }

  // Where its tags are at home: most of the notes with one, and more than one.
  for (const tag of card.tags) {
    const counts = index.tags.get(tag.toLowerCase());
    if (!counts) continue;
    const total = [...counts.values()].reduce((sum, n) => sum + n, 0);
    for (const [folder, n] of counts) if (folder && n >= AGREE && n * 2 > total) give(project(folder), TAGGED);
  }

  // Where its like went.
  const folders = new Map<string, number>();
  const parents = new Map<string, number>();
  const tags = new Map<string, number>();
  const has = new Set(card.tags.map((t) => t.toLowerCase()));
  const count = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);
  for (const found of similar) {
    // One that was filed since its like were looked for goes by the same title.
    const other = noteAt(notes, found.path) ?? directory.titled(found.title)[0];
    if (!other) continue;
    if (other.project) count(folders, other.project);
    const parent = other.parent ? byId.get(other.parent) : undefined;
    if (parent?.kind === "page") count(parents, parent.path);
    for (const tag of other.tags) if (!has.has(tag.toLowerCase()) && !KIND_TAGS.has(tag.toLowerCase())) count(tags, tag);
  }
  for (const [folder, n] of folders) if (n >= AGREE) give(project(folder), LIKE + 4 * n);
  for (const [path, n] of parents) if (n >= AGREE) give(path, LIKE + 1 + 4 * n);

  const places: Suggested[] = [];
  // Among equals a project before a page, and a page before a whiteboard; then as the vault has them.
  const rank = (key: string) => scores.get(key)! + (named.spots.has(key) ? 0 : index.spots.get(key)!.note!.kind === "project" ? 2 : 1);
  for (const key of [...scores.keys()].filter((key) => scores.get(key)! >= ENOUGH).sort((a, b) => rank(b) - rank(a))) {
    const place = placeOf(key);
    if (place) places.push(place);
    if (places.length === PLACES) break;
  }
  return {
    places,
    tags: [...tags]
      .filter(([, n]) => n >= AGREE)
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_TAGS)
      .map(([tag]) => tag),
  };

  /** The place as it is offered, or null when the item is there or cannot go there. */
  function placeOf(key: string): Suggested | null {
    const board = named.spots.get(key)?.board;
    const nameOf = (folder: string | null | undefined) => (folder ? (projectNote.has(folder) ? titleOf(projectNote.get(folder)!) : folder) : null);
    if (board) {
      const at = board.project ? projectNote.get(board.project) : undefined;
      if (at && isArchived(at)) return null;
      return { key, title: board.title, icon: lineIcon("board"), detail: nameOf(board.project) ?? "Whiteboard", go: { kind: "board", board: { path: board.path, title: board.title, project: board.project } } };
    }
    const note = index.spots.get(key)?.note;
    if (!note || note.path === card.path) return null;
    if (note.kind === "project") return note.project && note.project !== card.project ? { key, title: titleOf(note), icon: iconOf(note), detail: "Project", go: { kind: "move", project: note.project } } : null;
    if (nestable(notes, [card.path], note).length === 0) return null;
    return { key, title: titleOf(note), icon: iconOf(note), detail: nameOf(note.project) ?? "Page", go: { kind: "nest", parent: note.path } };
  }
}

/** Whether a place is still there to go to. */
export const stillThere = (place: Suggested, notes: readonly NoteMeta[], boards: readonly BoardInfo[]): boolean =>
  place.go.kind === "board" ? boards.some((b) => b.path === place.key) : noteAt(notes, place.key) !== undefined;
