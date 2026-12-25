// Ticking a to-do that comes back (repeat.ts): the done line stays and the
// next one is written under it; unticking takes that one back while nobody
// has touched it. Only the editor and the browser preview need this, so it is
// kept out of what a window starts with.

import { dueAt } from "./due";
import { nextDay, repeatOf, withDay } from "./repeat";

const TH = ["th", "st", "nd", "rd"];

/** From a rule's "every" to its last word, for the rules that go by the month. The rule is the last one in a text. */
export const EVERY_MONTHS = /^.*(?<!\S)every\s(?:\S+\s+)?(?:month|year)s?(?=[\s,]|$)/isu;

/** What is written after "every month" or "every year" in the words of a
 * to-do that is on its own day `own`, when it comes back on `day` in a month
 * too short for that: the 31st is not the 28th for ever after a February.
 * Null when nothing is; `at` is where in `text`. */
export function ownDayWords(text: string, day: string, own: number | null): { at: number; words: string } | null {
  if (own === null || Number(day.slice(8, 10)) >= own) return null;
  const repeat = repeatOf(text);
  if (repeat?.unit !== "months" || repeat.on !== null) return null;
  const found = EVERY_MONTHS.exec(text);
  return found && { at: found[0].length, words: ` on the ${own}${(own < 20 || own > 23) && own !== 31 ? "th" : TH[own % 10]}` };
}

/** The to-do `text` as it comes back on `day`, with its own day of the month written out where that month is too short. */
function moved(text: string, day: string, own: number | null): string | null {
  const said = ownDayWords(text, day, own);
  return withDay(said ? text.slice(0, said.at) + said.words + text.slice(said.at) : text, day);
}

/** The day of the month a to-do says it is on, where a month can be too short for it. */
function dayItSays(text: string): number | null {
  const repeat = repeatOf(text);
  return repeat?.unit === "months" && repeat.on !== null && repeat.on > 28 ? repeat.on : null;
}

/** Whether two to-dos are the same but for their day, and the day of the month one of them says. */
function alike(a: string, b: string): boolean {
  // Any day will do that is too early in its month to be on time.
  const [day, ofA, ofB] = ["2000-01-01", dayItSays(a), dayItSays(b)];
  return moved(a, day, ofB) === moved(b, day, ofA);
}

/** The day of the month a to-do due on `due`, or else ticked on `today`, is on by itself. */
export const ownDay = (due: string | null, today: string) => Number((due ?? today).slice(8, 10));

/** The same for a next one that stands there: from what it says, where a short month made it do so. */
export const ownDayOf = (due: string | null, next: string): number | null => (dayItSays(next) === null ? null : due === null ? dayItSays(next) : ownDay(due, due));

/** Whether the to-do `text`, coming back on `day`, goes on already in the
 * to-dos `under` it, in their order: one like it is open, or stands on `day`
 * or later. Ticking an old one again starts no second row. */
export function goesOn(text: string, day: string, under: Iterable<{ text: string; done: boolean }>): boolean {
  const due = dueAt(text)?.day ?? "";
  for (const other of under) {
    const its = dueAt(other.text)?.day;
    if (its === undefined || !alike(text, other.text)) return false;
    if ((its > due && !other.done) || its >= day) return true;
  }
  return false;
}

/** The to-do that comes after one that was ticked. */
export interface NextTask {
  /** Its line in the new body, from 0. */
  line: number;
  due: string;
  at?: string;
}

/** A body with a to-do ticked or unticked, and what came of it. */
export interface Ticked {
  body: string;
  /** The next one, when ticking wrote it. */
  next: NextTask | null;
  /** Whether unticking took the next one back. */
  takenBack: boolean;
}

const bare = (line: string) => line.replace(/\r?\n$/, "");

/** How wide a line's indent is; a tab goes to the next fourth column. */
function indentOf(line: string): number {
  let at = 0;
  for (const c of line) {
    if (c === " ") at += 1;
    else if (c === "\t") at = Math.floor(at / 4) * 4 + 4;
    else break;
  }
  return at;
}

/** Whether a line of text right under a list item, not indented, still belongs to its paragraph. */
const runsOn = (line: string) => !/^\s*(?:$|\d+[.)](?:\s|$)|\+(?:\s|$)|[#>|<`~$\-*_=])/.test(line);

/** The line after the last one of the item on `at`: what is nested in it goes with it, blank lines behind it do not. */
function endOf(lines: readonly string[], at: number): number {
  const own = indentOf(lines[at]!);
  let end = at + 1;
  let blank = false;
  for (let i = at + 1; i < lines.length; i++) {
    const line = bare(lines[i]!);
    if (line.trim() === "") blank = true;
    else if (indentOf(line) > own || (!blank && runsOn(line))) {
      end = i + 1;
      blank = false;
    } else break;
  }
  return end;
}

const BOX = /^(.*?)\[([ xX])\]/;
/** The text of a to-do's line behind its check box. */
const textAt = (line: string) => bare(line).replace(BOX, "");
const withBox = (line: string, done: boolean) => line.replace(BOX, `$1[${done ? "x" : " "}]`);

/** One to-do of a body, as `tasksIn` finds it. */
interface TaskLine {
  line: number;
  done: boolean;
}

/** The item on lines `at..end` as it comes back on `day`: open, with
 * everything nested in it open too. A nested to-do that already wrote its own
 * next one is left behind. */
function copyFor(lines: readonly string[], tasks: readonly TaskLine[], at: number, end: number, day: string, own: number | null): string[] {
  const line = lines[at]!;
  const text = textAt(line);
  const head = withBox(bare(line), false).slice(0, bare(line).length - text.length);
  const out = [head + moved(text, day, own)! + line.slice(bare(line).length)];
  for (let i = at + 1; i < end; i++) {
    const nested = lines[i]!;
    if (!tasks.some((t) => t.line === i && t.done)) out.push(nested);
    else if (repeatOf(textAt(nested)) === null) out.push(withBox(nested, false));
    else i = Math.min(endOf(lines, i), end) - 1;
  }
  return out;
}

/** The to-dos under the one on `line`, one after the other, as deep in the list as it is. */
function* tasksUnder(lines: readonly string[], tasks: readonly TaskLine[], line: number, end: number): Generator<{ text: string; done: boolean }> {
  for (let at = end; ; at = endOf(lines, at)) {
    const task = tasks.find((t) => t.line === at);
    if (!task || indentOf(lines[at]!) !== indentOf(lines[line]!)) return;
    yield { text: textAt(lines[at]!), done: task.done };
  }
}

/** `body` with the to-do on `line` (from 0) ticked or unticked, and the next
 * one written or taken back when it repeats; every other byte stays. `tasks`
 * are the body's to-dos. Null when `line` is no to-do or is so already. */
export function tickBody(body: string, tasks: readonly TaskLine[], line: number, done: boolean, today: string): Ticked | null {
  if (!tasks.some((t) => t.line === line && t.done !== done)) return null;
  const lines = body.split(/(?<=\n)/);
  const text = textAt(lines[line]!);
  const end = endOf(lines, line);
  const join = (own: readonly string[], from: number) => [...lines.slice(0, line), withBox(lines[line]!, done), ...lines.slice(line + 1, end), ...own, ...lines.slice(from)].join("");
  const repeat = repeatOf(text);
  if (!repeat) return { body: join([], end), next: null, takenBack: false };
  const due = dueAt(text);
  if (done) {
    const day = nextDay(repeat, due?.day ?? null, today);
    if (goesOn(text, day, tasksUnder(lines, tasks, line, end))) return { body: join([], end), next: null, takenBack: false };
    const own = copyFor(lines, tasks, line, end, day, ownDay(due?.day ?? null, today));
    // A list that ends the file without a line end keeps ending so.
    if (!lines[end - 1]!.endsWith("\n")) own[0] = (body.includes("\r\n") ? "\r\n" : "\n") + own[0];
    return { body: join(own, end), next: { line: end, due: day, ...(due?.at ? { at: due.at } : {}) }, takenBack: false };
  }
  // The one ticking wrote stands right under it, as it was written.
  const there = tasks.find((t) => t.line === end && !t.done);
  const day = there && dueAt(textAt(lines[end]!))?.day;
  if (day && (!due || day > due.day)) {
    const own = copyFor(lines, tasks, line, end, day, ownDayOf(due?.day ?? null, textAt(lines[end]!)));
    const to = endOf(lines, end);
    if (own.length === to - end && own.every((l, i) => bare(l) === bare(lines[end + i]!))) {
      const back = join([], to);
      // The file ended without a line end; it does again.
      return { body: to === lines.length && !lines[to - 1]!.endsWith("\n") ? bare(back) : back, next: null, takenBack: true };
    }
  }
  return { body: join([], end), next: null, takenBack: false };
}
