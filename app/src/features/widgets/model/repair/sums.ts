// A formula in the words of a spreadsheet or a programming language, in ours.

import { FUNCTIONS } from "../formula";
import { slug } from "../names";
import { squash } from "./words";

/** `loanAmount` and “Loan amount” as `loan_amount`. */
export function snake(word: string): string {
  return slug(word.replace(/([\p{Ll}\p{N}])(?=\p{Lu})/gu, "$1_"));
}

/** What names mean: the name in our sums for a part's title, its id or its squashed form. */
export interface Names {
  of: Map<string, string>;
  /** Titles of several words, the longest first. */
  titles: string[];
  /** The columns of each table by its name. */
  columns: Map<string, Map<string, string>>;
}

const CALLS: Readonly<Record<string, string>> = { avg: "average", mean: "average", ceiling: "ceil", iif: "if", roundup: "ceil", rounddown: "floor", total: "sum", ifempty: "if_empty", daysuntil: "days_until", dayssince: "days_since", counta: "count" };

/** The end of the bracket that opens at `from`, or -1. */
function closing(text: string, from: number): number {
  let depth = 0;
  for (let at = from; at < text.length; at++) {
    if (text[at] === "(") depth++;
    if (text[at] === ")" && --depth === 0) return at;
  }
  return -1;
}

function args(text: string): string[] {
  const out = [""];
  let depth = 0;
  for (const char of text) {
    if (char === "(") depth++;
    if (char === ")") depth--;
    if (char === "," && depth === 0) out.push("");
    else out[out.length - 1] += char;
  }
  return out.map((one) => one.trim());
}

/** Writes each call of `name` anew from what it was given. */
function calls(text: string, name: RegExp, write: (given: string[]) => string | null): string {
  let from = 0;
  for (let rounds = 0; rounds < 20; rounds++) {
    const found = name.exec(text.slice(from));
    if (!found) return text;
    const start = from + found.index;
    const open = start + found[0].length - 1;
    const end = closing(text, open);
    const put = end < 0 ? null : write(args(text.slice(open + 1, end)));
    if (put === null) from = open + 1;
    else text = text.slice(0, start) + put + text.slice(end + 1);
  }
  return text;
}

const inBrackets = (text: string) => (/^[\p{Alphabetic}\p{N}_.]+$/u.test(text) ? text : `(${text})`);

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Puts names in place, outside of words in quotation marks. */
function named(text: string, names: Names): string {
  let out = text.replace(/\{\{?\s*([^{}]+?)\s*\}?\}|\$\{?([\p{Alphabetic}_][\p{Alphabetic}\p{N}_.]*)\}?/gu, (_, braced?: string, dollar?: string) => (braced ?? dollar)!);
  for (const title of names.titles) {
    const pattern = new RegExp(`(?<![\\p{Alphabetic}\\p{N}_])${escaped(title).replace(/\s+/g, "\\s+")}(?![\\p{Alphabetic}\\p{N}_])`, "giu");
    out = out.replace(pattern, names.of.get(squash(title))!);
  }
  return out.replace(/([\p{Alphabetic}_][\p{Alphabetic}\p{N}_]*)(?:\.([\p{Alphabetic}\p{N}_]+))?(\s*\()?/gu, (whole, name: string, column: string | undefined, open: string | undefined) => {
    if (open !== undefined) {
      const plain = name.toLowerCase();
      const call = Object.hasOwn(FUNCTIONS, plain) ? plain : (CALLS[squash(name)] ?? plain);
      return column === undefined ? `${call}(` : whole;
    }
    const known = names.of.get(squash(name));
    if (column === undefined) return known ?? name;
    const table = known && names.columns.get(known);
    if (table) return `${known}.${table.get(squash(column)) ?? snake(column)}`;
    // `amount.value` and `row.cost`
    if (known && ["value", "val", "current"].includes(column.toLowerCase())) return known;
    if (["row", "this", "values", "inputs", "item"].includes(name.toLowerCase())) return names.of.get(squash(column)) ?? column;
    return whole;
  });
}

export function translated(formula: string, names: Names): string {
  let text = formula
    .trim()
    .replace(/^=(?!=)\s*/, "")
    .replace(/;$/, "")
    .replace(/[×·✕]/g, "*")
    .replace(/÷/g, "/")
    .replace(/[−–]/g, "-")
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/≠|<>|!==?/g, "!=")
    .replace(/={2,3}/g, "=")
    .replace(/\*\*/g, "^")
    .replace(/\bMath\s*\.\s*/g, "");
  text = calls(text, /-?\s*\bPMT\s*\(/i, ([rate, times, amount]) => (rate && times && amount ? `payment(${amount.replace(/^-\s*/, "")}, ${rate}, ${times})` : null));
  text = calls(text, /\b(?:pow|power)\s*\(/i, ([base, power]) => (base && power ? `${inBrackets(base)} ^ ${inBrackets(power)}` : null));
  // `3.5%` of something; `7 % 4` is what is left of a division.
  text = text.replace(/(\d+(?:\.\d+)?)\s*%(?!\s*[\p{Alphabetic}\p{N}_(.])/gu, "($1 / 100)");
  // The names of another part never stand in quotation marks.
  text = text
    .split(/("[^"]*"|'[^']*')/)
    .map((piece, index) => (index % 2 === 1 ? piece : named(piece, names)))
    .join("");
  const choice = /^([^?"']+)\?([^:"']+):([^:"']+)$/.exec(text);
  if (choice) text = `if(${choice.slice(1).map((one) => one.trim()).join(", ")})`;
  return text.replace(/\s+/g, " ").trim();
}
