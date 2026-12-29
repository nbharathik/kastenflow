// A view in a page, as its Markdown says it: a fixed list of pages between two
// comments, which other programs show as an ordinary list of links.
//
//   <!-- view gallery {"name":"Reading"} -->
//
//   - [[Page one]]
//   - [[projects/trip/pages/plan.md|Plan]] words beside it are kept
//
//   <!-- /view -->
//
// The kind is list, table, gallery or kanban ("board" is read as kanban); the
// settings are one JSON object, left out when there are none, with the keys a
// tag's view has. Everything here works on the text and touches only what it
// changes: every other byte, a setting this app does not know included, stays.

import { changeSettings, commentJson, readSettings, type Settings } from "./settings";
import { withoutPageEnding } from "../../lib/vault/note-name";

export type { Settings } from "./settings";

export const PAGES_KINDS = ["list", "table", "gallery", "kanban"] as const;
export type PagesKind = (typeof PAGES_KINDS)[number];

export interface PagesItem {
  /** What stands between the brackets: `Title`, `path#Heading|words`. */
  inner: string;
  /** The page the link names, without its heading and words. */
  target: string;
  /** The words shown in place of the title, or "". */
  label: string;
  /** The item's lines as written, without the line end after the last one. */
  raw: string;
}

export interface PagesForm {
  kind: PagesKind;
  settings: Settings;
  items: PagesItem[];
}

const OPENER = /^( {0,3}<!--[ \t]*view[ \t]+)(list|table|gallery|kanban|board)(?:([ \t]+)(\{.*\}))?([ \t]*-->[ \t]*)$/i;
const CLOSER = /^ {0,3}<!--[ \t]*\/view[ \t]*-->[ \t]*$/i;
/** An item that begins with a link. Five spaces after the bullet would make it code. */
const ITEM = /^( {0,3})([-*+])([ \t]{1,4})\[\[([^[\]\r\n]+)\]\]/;

interface Opener {
  before: string;
  word: string;
  gap: string;
  json: string;
  after: string;
}

function readOpener(line: string): Opener | null {
  const match = OPENER.exec(line);
  if (!match) return null;
  const json = match[4] ?? "";
  // A comment ends at its first `-->`, so settings that hold one are not all in it.
  if (json !== "" && (json.includes("-->") || !readSettings(json))) return null;
  return { before: match[1]!, word: match[2]!, gap: match[3] ?? "", json, after: match[5]! };
}

/** Whether a comment opens a view this app can draw, and whether one closes a view. */
export const isViewOpener = (html: string): boolean => readOpener(html.trim()) !== null;
export const isViewCloser = (html: string): boolean => CLOSER.test(html.trim());

const kindOf = (word: string): PagesKind => (word.toLowerCase() === "board" ? "kanban" : (word.toLowerCase() as PagesKind));

/** A block taken apart: joined again in this order, it is the block as it was. */
interface Parts {
  opener: Opener;
  /** The line ends and empty lines after the opener. */
  lead: string;
  items: string[];
  /** What stands between an item and the next: one fewer than there are items. */
  gaps: string[];
  /** The line ends and empty lines before the closer. */
  trail: string;
  closer: string;
  eol: string;
}

const join = ({ opener, lead, items, gaps, trail, closer }: Parts): string =>
  [opener.before, opener.word, opener.gap, opener.json, opener.after, lead, ...items.flatMap((item, i) => (i === 0 ? [item] : [gaps[i - 1]!, item])), trail, closer].join("");

/** How far in a line starts, a tab going on to the next multiple of four. */
function indentOf(line: string): number {
  let width = 0;
  for (const char of line) {
    if (char === " ") width++;
    else if (char === "\t") width += 4 - (width % 4);
    else break;
  }
  return width;
}

function takeApart(source: string): Parts | null {
  const lines = source.split(/(?<=\n)/);
  const words = (line: string) => line.replace(/\r?\n$/, "");
  const opener = lines.length > 1 ? readOpener(words(lines[0]!)) : null;
  const closer = lines.at(-1)!;
  if (!opener || !CLOSER.test(closer)) return null;
  const eol = lines[0]!.endsWith("\r\n") ? "\r\n" : "\n";
  let blank = lines[0]!.slice(words(lines[0]!).length);
  const parts: Parts = { opener, lead: "", items: [], gaps: [], trail: "", closer, eol };
  let bullet = "";
  /** Lines at least this far in belong to the item above. */
  let inside = 0;
  for (const line of lines.slice(1, -1)) {
    const text = words(line);
    const end = line.slice(text.length);
    if (text.trim() === "") {
      blank += line;
      continue;
    }
    const indent = indentOf(text);
    if (parts.items.length > 0 && indent >= inside) {
      parts.items[parts.items.length - 1] += blank + text;
    } else {
      const item = ITEM.exec(text);
      // Another bullet is another list, and a line that is no item is not the list's.
      if (!item || (bullet !== "" && item[2] !== bullet)) return null;
      bullet = item[2]!;
      inside = indentOf(text.slice(0, item[1]!.length)) + 1 + indentOf(item[3]!);
      if (parts.items.length === 0) parts.lead = blank;
      else parts.gaps.push(blank);
      parts.items.push(text);
    }
    blank = end;
  }
  if (parts.items.length === 0) parts.lead = blank;
  else parts.trail = blank;
  return parts;
}

/** The parts of a link's inner text. */
export function linkOf(inner: string): Omit<PagesItem, "raw"> {
  const bar = inner.indexOf("|");
  const head = bar < 0 ? inner : inner.slice(0, bar);
  const hash = head.indexOf("#");
  return { inner, target: (hash < 0 ? head : head.slice(0, hash)).trim(), label: bar < 0 ? "" : inner.slice(bar + 1).trim() };
}

/** The view a block's text says, or null when it is not one: then its comments and its list are ordinary blocks. */
export function readForm(source: string): PagesForm | null {
  const parts = takeApart(source);
  if (!parts) return null;
  return {
    kind: kindOf(parts.opener.word),
    settings: parts.opener.json ? readSettings(parts.opener.json)! : {},
    items: parts.items.map((raw) => ({ ...linkOf(ITEM.exec(raw)![4]!), raw })),
  };
}

/** What two links to the same page have in common, whatever their words, heading and capitals. */
export const targetKey = (inner: string): string => withoutPageEnding(linkOf(inner).target.toLowerCase());

/** A link fit to stand between `[[` and `]]`. */
const fit = (inner: string) => inner.replace(/[[\]]/g, "").replace(/\s*[\r\n]+\s*/g, " ").trim();

/** A link to add: what stands between its brackets, and the Markdown that goes on after it on its line, if any. */
export type NewLink = string | { link: string; words: string };

/** The items `links` make (without their bullets), but for empty ones and those already in `had` or named twice. */
function fresh(links: readonly NewLink[], had: Iterable<string>): string[] {
  const seen = new Set(had);
  return links.flatMap((entry) => {
    const { link, words } = typeof entry === "string" ? { link: entry, words: "" } : entry;
    const inner = fit(link);
    const key = targetKey(inner);
    if (key === "" || seen.has(key)) return [];
    seen.add(key);
    return [`[[${inner}]]${words.replace(/\s*[\r\n]+\s*/g, " ").trimEnd()}`];
  });
}

/** Runs `edit` on the parts of a block; a text that is no view, and an edit that changes nothing, gives the same text back. */
function edited(source: string, edit: (parts: Parts) => void): string {
  const parts = takeApart(source);
  if (!parts) return source;
  edit(parts);
  return join(parts);
}

/** Adds links (`Title` or `path|words`) at the end, or before item `at`. A page that is in the list already is not added again. */
export function addLinks(source: string, links: readonly NewLink[], at?: number): string {
  return edited(source, (parts) => {
    const adding = fresh(links, parts.items.map((raw) => targetKey(ITEM.exec(raw)![4]!)));
    if (adding.length === 0) return;
    const like = parts.items[0] ? ITEM.exec(parts.items[0])! : null;
    const items = adding.map((item) => (like ? like[1]! + like[2]! + like[3]! : "- ") + item);
    const between = parts.gaps[0] ?? parts.eol;
    if (parts.items.length === 0) {
      parts.lead = parts.eol + parts.eol;
      parts.trail = parts.eol + parts.eol;
    }
    const place = Math.max(0, Math.min(at ?? parts.items.length, parts.items.length));
    parts.items.splice(place, 0, ...items);
    parts.gaps.splice(Math.min(place, parts.gaps.length), 0, ...Array.from({ length: parts.items.length - 1 - parts.gaps.length }, () => between));
  });
}

/** Takes the items at these places out, with their words. */
export function takeOut(source: string, places: Iterable<number>): string {
  const gone = new Set(places);
  return edited(source, (parts) => {
    for (let i = parts.items.length - 1; i >= 0; i--) {
      if (!gone.has(i)) continue;
      parts.items.splice(i, 1);
      parts.gaps.splice(Math.min(i, parts.gaps.length - 1), 1);
    }
    if (parts.items.length === 0) parts.trail = "";
  });
}

/** Puts the items in a new order: `order` names their places now. Places it leaves out follow as they were; the space between items stays. */
export function reorder(source: string, order: readonly number[]): string {
  return edited(source, (parts) => {
    const wanted = [...new Set(order)].filter((i) => i in parts.items);
    const named = new Set(wanted);
    parts.items = [...wanted, ...[...parts.items.keys()].filter((i) => !named.has(i))].map((i) => parts.items[i]!);
  });
}

/** The same pages as another kind of view. */
export function withKind(source: string, kind: PagesKind): string {
  return edited(source, ({ opener }) => {
    if (kindOf(opener.word) !== kind) opener.word = kind;
  });
}

/** Sets these settings (undefined takes one out). The others keep their place and their text. */
export function withSettings(source: string, change: Settings): string {
  return edited(source, ({ opener }) => {
    opener.json = changeSettings(opener.json, change);
    if (opener.json === "") opener.gap = "";
    else if (opener.gap === "") opener.gap = " ";
  });
}

/** A new view of `links`, its lines ended by `eol`. */
export function makeForm(kind: PagesKind, links: readonly NewLink[], settings: Settings = {}, eol = "\n"): string {
  const said = Object.fromEntries(Object.entries(settings).filter(([, value]) => value !== undefined));
  const json = Object.keys(said).length > 0 ? ` ${commentJson(said)}` : "";
  return addLinks(`<!-- view ${kind}${json} -->${eol}${eol}<!-- /view -->`, links);
}

/** The view's pages as an ordinary list, for "Turn into a list of links": the items as they are written. */
export function plainList(source: string): string {
  const parts = takeApart(source);
  if (!parts) return source;
  return parts.items.flatMap((item, i) => (i === 0 ? [item] : [parts.gaps[i - 1]!, item])).join("");
}
