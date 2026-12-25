// Milkdown's own text handler skips all escaping for text that ends in
// whitespace, so `, [[x]], ` or `# not a heading ` are written raw and change
// meaning on the next load. Kasten always escapes, and keeps trailing spaces as
// spaces rather than `&#x20;`.
//
// Dollars: remark-math would escape every `$` in text, so a price
// saved as `\$5`. Only a dollar that would open math on the next load is
// escaped; a `$$` at the start of a line still is, by remark-math's own rule.
//
// Tildes: likewise, only a `~` that would strike words through on the next load
// is escaped, so `~5 min` is written as typed. The same for `==`.

import { remarkStringifyOptionsCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";

import { highlightsIn, lineOf } from "./blocks/highlight";
import { mathOpenings } from "./blocks/math-remark";
import { citationRawRanges } from "./cite/scan";

interface Unsafe {
  character: string;
  inConstruct?: string | string[];
  atBreak?: boolean;
}

interface SafeState {
  unsafe: Unsafe[];
  safe(value: string, info: Record<string, unknown>): string;
}

/** remark-math's rule that escapes every dollar inside a line of text. */
const everyDollar = (pattern: Unsafe) => pattern.character === "$" && !pattern.atBreak && pattern.inConstruct === "phrasing";

/** The rules that escape every tilde: inside a line for a strike, and at its start for a code fence. */
const everyTilde = (pattern: Unsafe) => pattern.character === "~";

/** Puts a backslash before the characters of `value` at `needed`, in `out`, which says the same with other escapes in it. */
function escapeAt(value: string, out: string, char: string, needed: ReadonlySet<number>): string {
  if (needed.size === 0) return out;
  // Escaping never adds or removes the character itself, so the nth written is the nth of the text.
  const at: number[] = [];
  for (let i = 0; i < value.length; i++) if (value[i] === char) at.push(i);
  let nth = -1;
  return out.replace(new RegExp(`\\\\?\\${char}`, "g"), (found) => {
    nth += 1;
    return found === char && needed.has(at[nth]!) ? `\\${char}` : found;
  });
}

const isWordish = (char: string | undefined) => char !== undefined && /[^\s\p{P}\p{S}]/u.test(char);
const isSpace = (char: string | undefined) => char === undefined || /\s/.test(char);

/** The tildes that would open or close a strike, or begin a code fence, on the next load. A run beside other formatting counts as both, to be safe. */
export function strikingTildes(value: string, parent?: { children?: { type: string; value?: string }[] }): Set<number> {
  const needed = new Set<number>();
  for (const fence of value.matchAll(/^[ \t]*~~~/gm)) needed.add(fence.index + fence[0].length - 3);
  // Without a second run beside it no strike can be: the usual `~5 min`.
  const beside = (parent?.children ?? []).map((child) => (child.type === "text" ? (child.value ?? "") : "\u0000")).join("");
  const base = beside.indexOf(value);
  // The same words twice in a line cannot be told apart: every tilde of theirs is escaped.
  if (base < 0 || beside.indexOf(value, base + 1) >= 0) return new Set(value.split("").flatMap((char, i) => (char === "~" ? [i] : [])));
  const line = beside;
  const runs = [...line.matchAll(/~+/g)].filter((run) => run[0].length <= 2);
  const edge = (char: string | undefined) => char === "\u0000";
  const opens = runs.map((run) => {
    const [prev, next] = [line[run.index - 1], line[run.index + run[0].length]];
    return edge(next) || edge(prev) || (!isSpace(next) && (isWordish(next) || !isWordish(prev)));
  });
  const closes = runs.map((run) => {
    const [prev, next] = [line[run.index - 1], line[run.index + run[0].length]];
    return edge(next) || edge(prev) || (!isSpace(prev) && (isWordish(prev) || !isWordish(next)));
  });
  runs.forEach((run, i) => {
    const paired = runs.some((other, j) => other[0].length === run[0].length && ((j > i && opens[i] && closes[j]) || (j < i && opens[j] && closes[i])));
    const start = run.index - base;
    if (paired) for (let k = 0; k < run[0].length; k++) if (start + k >= 0 && start + k < value.length) needed.add(start + k);
  });
  return needed;
}

/** The `=` that would begin a highlight on the next load. */
function highlightingSigns(value: string, parent?: { children?: { type: string; value?: string }[] }): Set<number> {
  const line = lineOf(parent?.children ?? [{ type: "text", value }]);
  const base = line.indexOf(value);
  const needed = new Set<number>();
  for (const { from, to } of highlightsIn(line)) for (const at of [from, to - 2]) if (at >= base && at < base + value.length) needed.add(at - base);
  return needed;
}

/** The dollars that would open a formula on the next load, with what stands beside the text in its line. */
function openingDollars(value: string, parent?: { children?: { type: string; value?: string }[] }): Set<number> {
  const said = (child: { type: string; value?: string }) => {
    if (child.type === "text") return child.value ?? "";
    return child.type === "inlineMath" ? "$" + (child.value ?? "") + "$" : "\u0000";
  };
  const line = (parent?.children ?? [{ type: "text", value }]).map(said).join("");
  const base = line.indexOf(value);
  // The same words twice in a line cannot be told apart: they are looked at alone.
  if (base < 0 || line.indexOf(value, base + 1) >= 0) return new Set(mathOpenings(value));
  return new Set(mathOpenings(line).map((at) => at - base));
}

/** Takes out backslashes that change nothing, so that what was typed is what the file says: a `*` with a space
 * on both sides, an `_` inside a word, an `@` with no site after it, a `[` whose `]` no address or name follows. */
export function leaner(out: string): string {
  if (!out.includes("\\")) return out;
  return out
    .replace(/(?<=[^\s\\][^\S\n]+)\\\*(?=[^\S\n])/g, "*")
    .replace(/(?<!\\)\\@(?![a-z0-9_-]+\.)/gi, "@")
    .replace(/(?<=[\p{L}\p{N}])(?:\\_)+(?=[\p{L}\p{N}])/gu, (run) => run.replaceAll("\\", ""))
    .replace(/(?<=[^\s[!\\][^\S\n]*)\\\[(?=[^[\]^@\\\n][^[\]\\\n]*\](?![[(:]|$))/g, "[");
}

function escapeText(value: string, state: SafeState, info: Record<string, unknown>, parent?: Parameters<typeof strikingTildes>[1]): string {
  const unsafe = state.unsafe;
  state.unsafe = unsafe.filter((pattern) => !everyDollar(pattern) && !everyTilde(pattern));
  let out: string;
  try {
    out = state.safe(value, { ...info, encode: [] }).replace(/(?<!\\)&#x20;/g, " ");
  } finally {
    state.unsafe = unsafe;
  }
  if (value.includes("$")) out = escapeAt(value, out, "$", openingDollars(value, parent));
  if (value.includes("~")) out = escapeAt(value, out, "~", strikingTildes(value, parent));
  if (value.includes("==")) out = escapeAt(value, out, "=", highlightingSigns(value, parent));
  return leaner(out);
}

// A citation, `[@key]` or `[see @a; @b, p. 4]`, is written as it was typed: the
// escaping above would turn its bracket into `\[` (so the vault no longer
// reads it as a citation) and an underscore of a key into `\_`. The brackets
// and the keys are kept as they are; the words between are escaped as usual.
function text(node: { value: string }, parent: Parameters<typeof strikingTildes>[1], state: SafeState, info: Record<string, unknown>): string {
  const { value } = node;
  const raw = citationRawRanges(value);
  if (raw.length === 0) return escapeText(value, state, info, parent);
  const around = (from: number, to: number) => ({ ...info, before: from === 0 ? info.before : value[from - 1], after: to === value.length ? info.after : value[to] });
  let out = "";
  let at = 0;
  for (const [from, to] of raw) {
    if (from > at) out += escapeText(value.slice(at, from), state, around(at, from), parent);
    out += value.slice(from, to);
    at = to;
  }
  return at < value.length ? out + escapeText(value.slice(at), state, around(at, value.length), parent) : out;
}

/** Replaces Milkdown's text handler; call from `editor.config`. */
export function configureTextEscaping(ctx: Ctx): void {
  ctx.update(remarkStringifyOptionsCtx, (prev) => ({
    ...prev,
    handlers: { ...prev.handlers, text: text as never },
  }));
}
