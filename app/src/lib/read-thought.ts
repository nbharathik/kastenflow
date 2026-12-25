// What somebody means by a line they type to keep: "Call Ana tomorrow 14:00
// #work" is a to-do with a day, a time and a tag. Read by every field that
// takes a thought or a to-do, and written as plain Markdown.
//
// Nothing is guessed. A mark says what is meant (`[]`, `@friday`, `#tag`,
// `>project`); without one, only a day at the very end counts, in words that
// can mean nothing else, and never in a longer text. Whatever is not
// understood stays the words it was.
//
// The core reads the same (`kasten_core::thought`);
// `fixtures/days/thoughts.json` holds the cases both are held to.

import { isAddress } from "./address";
import { addDays, isoDay } from "./dates";
import { foreignDay, inEnglish } from "./thought-day-words";
import { dueAt } from "./due";
import { parseWhen, type When } from "./natural-date";
import { nextDay, repeatOf } from "./repeat";

/** Something that was understood, as the chips under a field show it. */
export type ThoughtPart = {
  /** Names it while the text changes round it: to leave it as words. */
  key: string;
  /** The words it was read from. */
  said: string;
} & ({ kind: "todo" } | { kind: "when"; day: string; time: string | null } | { kind: "repeat"; rule: string } | { kind: "tag"; tag: string } | { kind: "project"; slug: string; title: string } | { kind: "link" });

export interface Thought {
  /** Whether its first line is a to-do. */
  todo: boolean;
  /** The first line as Markdown, a to-do's without its box. */
  line: string;
  /** All of it as Markdown, a to-do with its box. */
  markdown: string;
  /** The tags it names, each once, without `#`. */
  tags: string[];
  /** The project it names. */
  project: { slug: string; title: string } | null;
  parts: ThoughtPart[];
}

export interface ThoughtOptions {
  now?: Date;
  /** The day weeks start on: 1 Monday, 0 Sunday, 6 Saturday. */
  weekStart?: number;
  /** The projects `>name` can mean. */
  projects?: readonly { slug: string; title: string }[];
  /** The field takes to-dos only, so every line is one. */
  todo?: boolean;
  /** The keys of the parts to leave as words. */
  off?: ReadonlySet<string>;
}

const BOX = /^\s*(?:[-*+]\s+\[[ xX]?\]|\[ ?\])\s+(?=\S)/;
const WHOLE_BOX = /^\s*[-*+] \[[ xX]\] /;
/** "todo list for the trip" is about a list. */
const TODO_WORD = /^\s*(?:(?:todo|to-do|to do):\s*|(?:todo|to-do)\s+)(?!(?:lists?|apps?|items?)\b)(?=\S)/i;
/** A line that is a list, a quote, a table, a heading or code already. */
const BLOCK = /^\s*(?:[-*+]\s|\d+[.)]\s|>\s|\||#{1,6}\s|```|~~~|\$\$)/;
const FENCE = /^\s*(?:```|~~~)/;
/** Code, links and pictures: nothing in them is a mark. */
const CLOSED = /`[^`]*`|\[\[[^\]]*\]\]|\]\([^)]*\)|\$[^$]+\$/g;
const TAG = /^#([\p{Alphabetic}\p{N}_-][\p{Alphabetic}\p{N}_/-]*?)\/*[.,;:!?)]*$/u;

const FULL_DAYS = "monday tuesday wednesday thursday friday saturday sunday";
const SHORT_DAYS = "mon tue tues wed weds thu thur thurs fri sat sun";
const MONTHS = "january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec";
const COUNTS = "a an one two three four five six seven eight nine ten eleven twelve";
/** Every word a day may be said with, whole: `parseWhen` also takes the start of one, and Tom is not tomorrow. */
const WORDS = new Set(`${FULL_DAYS} ${SHORT_DAYS} ${MONTHS} ${COUNTS} today tomorrow tmrw tmr yesterday next this last on at in the of day days week weeks month months year years after before ago noon midnight am pm`.split(" "));
const NUMBER = /^\d[\d:/-]*(?:am|pm|st|nd|rd|th)?$/;
/** Said without a mark, these are words as often as days. */
const UNSURE = /^(?:(?:sat|sun|wed)|(?:next|this|last) (?:week|month|year)|the \d+(?:st|nd|rd|th))$/;
/** What a day after these words belongs to is not when to do it. */
const NOT_AFTER = new Set("since until till from before after every each last of for to and or than like about not no was were is are be it's that's once twice good black easter ash palm cyber happy the a an my our your his her their this next".split(" "));
/** Said before a day, these only join it on. */
const JOINS = new Set(["by", "due", "on"]);
/** The most words a day and its time take. */
const MOST = 7;

const bare = (word: string) => word.replace(/[.,;:!?)]+$/, "");
const pad = (n: number) => String(n).padStart(2, "0");
const clockOf = (now: Date) => `${pad(now.getHours())}:${pad(now.getMinutes())}`;

/** The day and time `phrase` is, only when every word of it is one that says a day. */
function plainWhen(phrase: string, now: Date, weekStart: number): When | null {
  const words = inEnglish(phrase.toLowerCase().replace(/,/g, " ").split(/\s+/).filter(Boolean));
  if (!words.every((word) => WORDS.has(word) || NUMBER.test(word))) return null;
  return parseWhen(words.join(" "), { now, weekStart });
}

/** A time alone is the next time the clock says so. */
function nextTime(time: string, now: Date): When {
  const today = isoDay(now);
  return { day: time > clockOf(now) ? today : addDays(today, 1), time, dated: true };
}

/** The first day a to-do that comes back is on, today included. */
function firstDay(text: string, today: string): string | null {
  const repeat = repeatOf(text);
  if (!repeat) return null;
  const own = repeat.unit === "days" || repeat.unit === "weeks" || (repeat.unit === "months" && repeat.on === null);
  // The next one after yesterday; every other Monday begins with the first.
  return own ? today : nextDay({ ...repeat, every: 1 }, null, addDays(today, -1));
}

interface Line {
  todo: boolean;
  /** Its box as typed, when it has a whole one. */
  box: string | null;
  text: string;
  tags: string[];
  project: Thought["project"];
  parts: ThoughtPart[];
}

interface LineOptions {
  now: Date;
  weekStart: number;
  projects: readonly { slug: string; title: string }[];
  off: ReadonlySet<string>;
  /** Every line is a to-do. */
  todo: boolean;
  /** The whole thought is this line, so a day at its end needs no mark. */
  alone: boolean;
}

function readLine(whole: string, { now, weekStart, projects, off, todo: always, alone }: LineOptions): Line {
  const parts: ThoughtPart[] = [];
  const keep = (part: ThoughtPart) => !off.has(part.key) && parts.push(part) > 0;
  const mark = BOX.exec(whole) ?? TODO_WORD.exec(whole);
  const marked = mark !== null && (always || keep({ kind: "todo", key: "todo", said: mark[0].trim() }));
  const box = marked ? (WHOLE_BOX.exec(whole)?.[0] ?? null) : null;
  // A mark that was left as words says it is no to-do, whatever day it names.
  const note = mark !== null && !marked;
  const said = marked ? whole.slice(mark[0].length) : whole.trim();
  const words = [...said.matchAll(/\S+/g)].map((m) => ({ text: m[0], at: m.index }));
  /** What each word is written as; null for one that goes. */
  const out: (string | null)[] = words.map((w) => w.text);
  const closed = [...said.matchAll(CLOSED)].map((m) => [m.index, m.index + m[0].length] as const);
  const isClosed = (i: number) => closed.some(([from, to]) => words[i]!.at < to && words[i]!.at + words[i]!.text.length > from);
  const phrase = (from: number, to: number) => words.slice(from, to).map((w) => w.text).join(" ");
  const free = (from: number, to: number) => words.slice(from, to).every((_, i) => !isClosed(from + i));
  /** Words that are a mark of their own, not part of what is said. */
  const marks = new Set<number>();
  /** Tags, also those left as words: a day may stand before them at the end. */
  const tagged = new Set<number>();

  const block = !marked && !always && BLOCK.test(whole);
  let project: Thought["project"] = null;
  const tags: string[] = [];
  words.forEach((word, i) => {
    if (isClosed(i) || marks.has(i)) return;
    const tag = TAG.exec(word.text)?.[1];
    if (tag && !/^\d+$/.test(tag)) {
      tagged.add(i);
      if (!keep({ kind: "tag", key: `tag:${tag.toLowerCase()}`, said: word.text, tag })) return;
      if (tags.some((t) => t.toLowerCase() === tag.toLowerCase())) parts.pop();
      else tags.push(tag);
      marks.add(i);
    } else if (!block && !project && word.text.startsWith(">") && word.text.length > 1) {
      for (let to = Math.min(words.length, i + MOST); to > i && !project; to--) {
        const name = bare(phrase(i, to).slice(1)).toLowerCase();
        const found = projects.find((p) => p.slug.toLowerCase() === name) ?? projects.find((p) => p.title.trim().toLowerCase() === name);
        if (!found || !free(i, to) || !keep({ kind: "project", key: `project:${found.slug}`, said: phrase(i, to), slug: found.slug, title: found.title })) continue;
        project = { slug: found.slug, title: found.title };
        for (let k = i; k < to; k++) {
          marks.add(k);
          out[k] = null;
        }
      }
    }
  });

  /** Whether anything is left to do or say without the words `from` to `to`. */
  const says = (from: number, to: number) => words.some((w, i) => (i < from || i >= to) && !marks.has(i) && /[\p{Alphabetic}\p{N}]/u.test(w.text));
  const written = (when: Pick<When, "day" | "time">) => `@${when.day}${when.time ? ` ${when.time}` : ""}`;
  const today = isoDay(now);
  let day = dueAt(said);
  let dated = false;

  /** Takes the words `from` to `to` for a day, written where `at` stands. */
  const take = (when: When, from: number, to: number, rest = "") => {
    const heard = phrase(from, to);
    if (!says(from, to) || !keep({ kind: "when", key: `when:${bare(heard).toLowerCase()}`, said: heard, day: when.day, time: when.time })) return false;
    for (let i = from; i < to; i++) {
      out[i] = null;
      marks.add(i);
    }
    out[from] = written(when) + rest;
    day = { day: when.day, at: when.time };
    dated = true;
    return true;
  };

  // `@friday 3pm`, wherever it stands: the most words after the sign that are a day.
  if (!block && !note) {
    for (let i = 0; i < words.length && !dated; i++) {
      if (!/^@[\p{Alphabetic}\p{N}]/u.test(words[i]!.text) || marks.has(i)) continue;
      for (let to = Math.min(words.length, i + MOST); to > i; to--) {
        if (!free(i, to) || words.slice(i, to).some((_, k) => marks.has(i + k))) continue;
        const typed = phrase(i, to);
        const found = plainWhen(bare(typed.slice(1)), now, weekStart);
        if (!found) continue;
        // One written out already is as it was; only its chip is new.
        take(found.dated ? found : nextTime(found.time!, now), i, to, typed.slice(bare(typed).length));
        break;
      }
    }
  }

  const doing = marked || always;
  if (!block && !note && (alone || doing)) {
    let end = words.length;
    while (end > 0 && (marks.has(end - 1) || tagged.has(end - 1))) end--;
    // "every monday 9:00", at the very end.
    let rule = -1;
    for (let i = Math.max(1, end - MOST); i < end; i++) if (words[i]!.text.toLowerCase() === "every" && free(i, end)) rule = i;
    if (rule > 0) {
      for (let to = end; to > rule + 1; to--) {
        const heard = phrase(rule, to);
        const time = to === end ? null : plainWhen(phrase(to, end), now, weekStart);
        if ((to < end && (!time || time.dated)) || (time && day)) continue;
        const first = firstDay(`x ${heard}`, today);
        if (!first || !says(rule, end) || !keep({ kind: "repeat", key: `repeat:${heard.toLowerCase()}`, said: heard, rule: heard })) continue;
        for (let i = rule; i < end; i++) marks.add(i);
        if (!day) {
          const when = { day: first, time: time?.time ?? null };
          parts.push({ kind: "when", key: `repeat:${heard.toLowerCase()}`, said: phrase(rule, end), ...when });
          for (let i = to; i < end; i++) out[i] = null;
          out[to - 1] = `${out[to - 1]} ${written(when)}`;
          day = { day: first, at: when.time };
        }
        dated = true;
        break;
      }
    }
    // A day at the end, in words that can be nothing else.
    for (let from = Math.max(0, end - MOST); from < end && !day && !dated; from++) {
      if (!free(from, end) || words.slice(from, end).some((_, k) => marks.has(from + k))) continue;
      const heard = phrase(from, end).toLowerCase();
      const found = plainWhen(heard, now, weekStart);
      const foreign = foreignDay(heard);
      if (!found || UNSURE.test(heard) || foreign?.unsure || (found.dated ? found.day < today : !doing || !heard.startsWith("at "))) continue;
      // "What I learned today" is no plan.
      if (inEnglish([heard])[0] === "today" && !doing) break;
      let start = from;
      const joins = (word: string) => JOINS.has(word) || foreign?.joins(word);
      while (start > 0 && joins(words[start - 1]!.text.toLowerCase())) start--;
      const before = words[start - 1]?.text.toLowerCase().replace("’", "'") ?? "";
      if (NOT_AFTER.has(before) || foreign?.notAfter(before) || before.endsWith("'s")) break;
      if (take(found.dated ? found : nextTime(found.time!, now), start, end) && start > 0) out[start - 1] = out[start - 1]?.replace(/[,;:]$/, "") ?? null;
      break;
    }
    // "Tomorrow 14:00 call Ana": a day first, with its time.
    for (let to = Math.min(words.length - 1, MOST); to > 1 && !day && !dated; to--) {
      const found = free(0, to) ? plainWhen(bare(phrase(0, to)), now, weekStart) : null;
      if (!found?.dated || !found.time || found.day < today || !take(found, 0, to)) continue;
      const mine = out[0]!;
      out[0] = null;
      let last = words.length - 1;
      while (last > to && (marks.has(last) || tagged.has(last))) last--;
      out[last] = `${out[last]} ${mine}`;
    }
  }

  const todo = doing || (dated && !block);
  if (todo && !doing) parts.unshift({ kind: "todo", key: parts.find((p) => p.kind === "when" || p.kind === "repeat")!.key, said: "" });
  // A note's tags at its ends are only tags; one inside a sentence is a word of it as well.
  if (!todo && says(0, 0)) {
    for (let i = 0; i < words.length && marks.has(i); i++) out[i] = null;
    for (let i = words.length - 1; i >= 0 && marks.has(i); i--) out[i] = null;
  }
  let text = "";
  words.forEach((word, i) => {
    if (out[i] === null) return;
    const before = i === 0 ? "" : said.slice(words[i - 1]!.at + words[i - 1]!.text.length, word.at);
    text += (text ? before || " " : "") + out[i];
  });
  return { todo, box, text, tags, project, parts };
}

const NOTHING: ReadonlySet<string> = new Set();
const ORDER: readonly ThoughtPart["kind"][] = ["todo", "when", "repeat", "project", "tag", "link"];

/** What `text` means. Its first line is read whole; of the others only those
 * that are marked as to-dos, and the rest stay as they were typed. */
export function readThought(text: string, { now = new Date(), weekStart = 1, projects = [], todo = false, off = NOTHING }: ThoughtOptions = {}): Thought {
  const typed = text.trim();
  if (isAddress(typed) && !todo) return { todo: false, line: typed, markdown: typed, tags: [], project: null, parts: [{ kind: "link", key: "link", said: typed }] };
  const lines = typed.split(/\r?\n/);
  const options = { now, weekStart, projects, off, todo };
  const first = readLine(lines[0]!, { ...options, alone: lines.length === 1 });
  const written = (line: Line) => (line.todo && line.text ? `${line.box ?? "- [ ] "}${line.text}` : line.text);
  const out = [written(first)];
  const tags = [...first.tags];
  const parts = [...first.parts];
  let fence = FENCE.test(lines[0]!);
  for (const line of lines.slice(1)) {
    if (FENCE.test(line)) fence = !fence;
    if (fence || !BOX.test(line)) {
      // Prose right under a to-do would run on in it.
      if (out.length === 1 && first.todo && line.trim() && !BLOCK.test(line)) out.push("");
      out.push(line);
      continue;
    }
    const more = readLine(line, { ...options, projects: [], alone: false });
    out.push(more.todo ? (more.box ?? `${/^\s*/.exec(line)![0]}- [ ] `) + more.text : line);
    for (const part of more.parts) {
      if (part.kind === "tag" && tags.some((t) => t.toLowerCase() === part.tag.toLowerCase())) continue;
      if (part.kind === "tag") tags.push(part.tag);
      if (part.kind !== "todo") parts.push(part);
    }
  }
  parts.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  return { todo: first.todo, line: first.text, markdown: out.join("\n"), tags, project: first.project, parts };
}
