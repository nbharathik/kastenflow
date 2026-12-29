// "Talk on Friday at 10, 15 minutes, Room 4": when a talk is given, how long there is, where and to whom, read from one line. Days and
// times are read by the reader every field for a thought uses (lib/read-thought.ts, lib/natural-date.ts); only what is a talk's own, its
// length, its place and its audience, is read here. What is understood is shown before it is kept, and every part has a field to put it right.

import { parseWhen } from "../../../lib/natural-date";
import { readThought } from "../../../lib/read-thought";
import { readTyped } from "../../../lib/typed-day";

export interface TalkWords {
  /** `YYYY-MM-DD`. */
  day?: string;
  /** `HH:MM` on 24 hours. */
  time?: string;
  minutes?: number;
  place?: string;
  audience?: string;
}

interface Options {
  now?: Date;
  weekStart?: number;
}

/** The longest a talk may be, as the deck's format has it. */
export const LONGEST = 600;

const NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, "forty-five": 45, sixty: 60 };
const AMOUNT = `(\\d{1,3}(?:[.,]\\d)?|${Object.keys(NUMBERS).sort((a, b) => b.length - a.length).join("|")})`;
/** Not "in 15 minutes": that is when, not how long. */
const NOT_IN = "(?<!\\bin\\s+)";
const START = "(?:\\bfor\\s+|\\babout\\s+|(?<![\\p{L}\\p{N}]))";
const HALF = new RegExp(`${NOT_IN}${START}half\\s+an?\\s+hour\\b`, "iu");
const HOURS = new RegExp(`${NOT_IN}${START}${AMOUNT}[\\s-]*(?:hours?|hrs?|h)(?:\\s*(?:and\\s+)?(?:(half)|(\\d{1,2})(?:\\s*(?:minutes?|mins?|m))?))?(?![\\p{L}\\p{N}:])`, "iu");
const MINUTES = new RegExp(`${NOT_IN}${START}${AMOUNT}(?:[\\s-]*(?:minutes?|mins?)(?![\\p{L}\\p{N}])|\\s?['’′](?![\\p{L}\\p{N}]))`, "iu");

const amount = (text: string) => NUMBERS[text.toLowerCase()] ?? Number(text.replace(",", "."));

/** Takes the length out of `text`, a comma left in its place. */
function takeLength(text: string): { text: string; minutes?: number } {
  const half = HALF.exec(text);
  const hours = half ? null : HOURS.exec(text);
  const found = half ?? hours ?? MINUTES.exec(text);
  if (!found) return { text };
  const minutes = half ? 30 : hours ? amount(hours[1]!) * 60 + (hours[2] ? 30 : Number(hours[3] ?? 0)) : amount(found[1]!);
  if (minutes < 1 || minutes > LONGEST) return { text };
  return { text: `${text.slice(0, found.index)} , ${text.slice(found.index + found[0].length)}`, minutes: Math.round(minutes) };
}

/** "at 10" and "at 10.30" as the reader of times writes them. It wants minutes or am and pm, as in a thought "at 10" may be anything; of a
 * talk it is the hour. Nobody gives a talk at three in the night, so a bare 1 to 6 is in the afternoon. */
const HOUR = /(^|[\s,;])(?:at|@)\s*(\d{1,2})(?:[.h](\d{2})|\s*h\b|\s+o['’]?clock)?(?=\s*(?:$|[,;.!]|(?:on|for|in|to|today|tomorrow|next|this|mon|tue|wed|thu|fri|sat|sun)))/giu;
const withHours = (text: string) =>
  text.replace(HOUR, (whole, before: string, hour: string, minute: string | undefined) => {
    const h = Number(hour);
    if (h > 23 || Number(minute ?? 0) > 59) return whole;
    return `${before}at ${minute === undefined && h >= 1 && h <= 6 ? h + 12 : h}:${minute ?? "00"}`;
  });

/** The words of `text` from the start that are a day or a time, as many as there are; null when it begins with none. */
function whenAt(text: string, now: Date, weekStart: number) {
  if (!/^[\p{L}\p{N}]/u.test(text)) return null;
  // A mark in a thought says that a day follows, wherever it stands; the reader then takes the words that are one, and only whole words.
  const part = readThought(`x @${text}`, { now, weekStart, todo: true }).parts.find((each) => each.kind === "when");
  if (!part || !part.said.startsWith("@")) return null;
  const said = part.said.slice(1).replace(/[.,;:!?)]+$/, "");
  const when = parseWhen(said, { now, weekStart });
  return when && { ...when, length: said.length };
}

const TIDY = /^[\s,;.:]+|[\s,;.:]+$/g;
const FILLER = /^(?:(?:my|the|a|an|our)\s+)?(?:talk|presentation|lecture|seminar|given|give\s+it|giving\s+it|i\s+give\s+it|it\s+is|it['’]s)(?![\p{L}\p{N}])\s*/iu;
const LEFT_OVER = /^(?:on|at|by|and|from|for|in|to)$/i;

/** The place and the audience, from what is left once the day, the time and the length are taken out. */
function rest(text: string): Pick<TalkWords, "place" | "audience"> {
  const out: Pick<TalkWords, "place" | "audience"> = {};
  const places: string[] = [];
  for (const piece of text.split(/[,;]/)) {
    const words = piece.replace(TIDY, "").replace(FILLER, "").replace(/\s+(?:on|at|by|and|from|for|in|to)$/i, "").trim();
    if (!words || LEFT_OVER.test(words)) continue;
    const to = /^(?:to|for)\s+(.+?)(?:\s+(?:in|at)\s+(.+))?$/iu.exec(words);
    const both = to ? null : /^(?:in|at)?\s*(.+?)\s+(?:to|for)\s+(.+)$/iu.exec(words);
    const audience = to?.[1] ?? both?.[2];
    const place = to ? to[2] : (both?.[1] ?? words).replace(/^(?:in|at)\s+/i, "");
    if (audience) out.audience ??= audience;
    if (place) places.push(place);
  }
  if (places.length > 0) out.place = places.join(", ");
  return out;
}

/** What one line says of a talk. What is not said is not there. */
export function readTalk(text: string, { now = new Date(), weekStart = 1 }: Options = {}): TalkWords {
  const { text: without, minutes } = takeLength(text);
  const line = withHours(without);
  const out: TalkWords = {};
  let left = "";
  let onlyWeekday = false;
  for (let at = 0; at < line.length; ) {
    const starts = at === 0 || /[\s,;(]/.test(line[at - 1]!);
    const when = starts ? whenAt(line.slice(at), now, weekStart) : null;
    if (when) {
      // "Friday, 9 October": the second says it better.
      if (when.dated && (out.day === undefined || onlyWeekday)) {
        out.day = when.day;
        onlyWeekday = !/\d/.test(line.slice(at, at + when.length));
      }
      if (when.time !== null) out.time ??= when.time;
      left = `${left.replace(/(^|\s)(?:on|at|by|from)\s*$/i, "$1")},`;
      at += when.length;
    } else {
      left += line[at];
      at += 1;
    }
  }
  if (out.day === undefined) {
    // As the person's own language writes a day, a part of the line at a time.
    const pieces = left.split(",");
    const found = pieces.findIndex((piece) => {
      const read = piece.trim() ? readTyped(piece.trim(), { now, weekStart, time: true }) : null;
      if (!read) return false;
      out.day = read.value.slice(0, 10);
      if (read.value.length > 10) out.time ??= read.value.slice(11, 16);
      return true;
    });
    if (found >= 0) left = pieces.filter((_, i) => i !== found).join(",");
  }
  if (minutes !== undefined) out.minutes = minutes;
  return { ...out, ...rest(left) };
}
