// A model's answer as a loose tree: keys, values and what stands under them,
// whether it was written as our lines, as YAML or as JSON.

import { isWord } from "./words";

export interface Loose {
  /** Whether it is one of a list: `- …` or a thing in `[…]`. */
  item: boolean;
  /** Empty when the line has no key. */
  key: string;
  value: string;
  /** The whole line without its bullet, for lists of words with a colon in them. */
  raw: string;
  kids: Loose[];
}

export interface Tree {
  nodes: Loose[];
  /** It stops in the middle, so its last thing may not be whole. */
  cut: boolean;
}

const QUOTES: readonly (readonly [string, string])[] = [['"', '"'], ["'", "'"], ["`", "`"], ["“", "”"], ["„", "“"], ["‘", "’"], ["«", "»"], ["**", "**"], ["__", "__"]];

/** A value without quotation marks or bold round the whole of it. */
export function bare(text: string): string {
  let value = text.trim();
  for (let again = true; again; ) {
    again = false;
    for (const [open, close] of QUOTES) {
      const inner = value.slice(open.length, -close.length);
      if (value.length > open.length + close.length && value.startsWith(open) && value.endsWith(close) && !inner.includes(open) && !inner.includes(close)) {
        value = inner.trim();
        again = true;
      } else if (value === open + close) {
        value = "";
      }
    }
  }
  return value;
}

const leaf = (value: string, item: boolean): Loose => ({ item, key: "", value: bare(value), raw: value.trim(), kids: [] });

/** Splits a line into its key and value; a line without a key is all value. */
function pair(text: string): { key: string; value: string } {
  // `**Title:** Loan` and `**Title**: Loan`
  const line = text.replace(/^(\*\*|__)([^*_]+?)(:?)\1(:?)\s*(?=\S)/, (_, __, inner: string, a: string, b: string) => (a || b ? `${inner}: ` : `${inner} `));
  const colon = /^["'`“]?([^:：|"'`“”=]{1,40}?)["'`”]?\s*[:：]\s*(.*)$/.exec(line);
  if (colon) return { key: colon[1]!.trim(), value: colon[2]! };
  for (const sign of [/^([\p{L}_ ]{1,30}?)\s*=\s*(.*)$/u, /^([\p{L}_ ]{1,30}?)\s+[-–—]\s+(.*)$/u]) {
    const found = sign.exec(line);
    if (found && isWord(found[1]!)) return { key: found[1]!.trim(), value: found[2]! };
  }
  return { key: "", value: line };
}

function nodeOf(text: string, item: boolean): Loose {
  const { key, value } = pair(text);
  // `[x] Passport` is a ticked line, not a list with an x in it.
  if (/^(?:\{|\[(?![ xX✓]?\]\s))/.test(value.trim())) {
    const inner = json(value);
    if (inner && !inner.cut) return { item, key, value: "", raw: text, kids: inner.nodes };
  }
  return { item, key, value: bare(value), raw: text.trim(), kids: [] };
}

/** `slider: Years, min: 1, max: 40` on one line, as a line for each. */
function split(node: Loose): Loose[] {
  if (node.key === "" || !/,\s*[a-z]+\s*[:=]/i.test(node.value)) return [node];
  const [first = "", ...rest] = node.value.split(/,\s*(?=[a-z]+\s*[:=]\s*[^,]*)/i);
  const more = rest.map((one) => nodeOf(one, false));
  if (more.length === 0 || !more.every((one) => one.key !== "" && isWord(one.key))) return [node];
  return [{ ...node, value: bare(first), raw: `${node.key}: ${first}` }, ...more];
}

/** Our own lines and YAML, whatever their spaces: what is further in belongs to what is above. */
export function lines(text: string): Loose[] {
  const top: Loose[] = [];
  const open: { node: Loose; indent: number }[] = [];
  let block: { node: Loose; indent: number } | null = null;
  for (const line of text.split(/\r?\n/)) {
    const flat = line.replace(/\t/g, "  ").replace(/\u00a0/g, " ").trimEnd();
    const body = flat.trimStart();
    const indent = flat.length - body.length;
    if (block && (body === "" || indent > block.indent)) {
      // The lines under `text: |` are its words.
      block.node.value = `${block.node.value}\n${body}`.trim();
      continue;
    }
    block = null;
    if (body === "" || /^#/.test(body) || /^(?:-{3,}|\.{3}|`{3,}.*|~{3,}.*|[-|:\s]+\|[-|:\s]*)$/.test(body)) continue;
    const bullet = /^(?:[-*•+–]\s+|\d{1,2}[.)]\s+|[-*•]$)/.exec(body);
    // A row of a Markdown table is one of a list too.
    const item = bullet !== null || body.startsWith("|");
    const [node, ...more] = split(nodeOf(body.slice(bullet?.[0].length ?? 0), item));
    while (open.length > 0) {
      const last = open[open.length - 1]!;
      if (last.indent < indent) break;
      // YAML lets a list begin in the column of its key.
      if (last.indent === indent && item && !last.node.item && last.node.key !== "" && last.node.value === "" && last.node.kids.every((kid) => kid.item)) break;
      open.pop();
    }
    const into = open[open.length - 1]?.node.kids ?? top;
    into.push(node!);
    if (item) node!.kids.push(...more);
    else into.push(...more);
    if (/^[|>][-+]?$/.test(node!.value) && !item) {
      node!.value = "";
      block = { node: node!, indent };
    }
    open.push({ node: node!, indent });
  }
  return top;
}

const DEEPEST = 40;

/** JSON as models write it: comments, single quotes, a comma too many, a missing end. Null when it is none. */
export function json(text: string): Tree | null {
  let at = 0;
  let cut = false;
  const skip = () => {
    for (;;) {
      const space = /^(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)/.exec(text.slice(at, at + 2000));
      if (!space) return;
      at += space[0].length;
    }
  };
  const quoted = (): string | undefined => {
    const close = QUOTES.find(([open]) => open.length === 1 && open === text[at])?.[1];
    if (!close) return undefined;
    let value = "";
    for (at++; at < text.length; at++) {
      const char = text[at]!;
      if (char === close) {
        at++;
        return value;
      }
      if (char !== "\\") value += char;
      else {
        const next = text[++at] ?? "";
        if (next === "u") {
          value += String.fromCharCode(parseInt(text.slice(at + 1, at + 5), 16) || 32);
          at += 4;
        } else value += { n: "\n", t: " ", r: "" }[next] ?? next;
      }
    }
    cut = true;
    return undefined;
  };
  const scalar = (ends: RegExp): string | undefined => {
    if (QUOTES.some(([open]) => open === text[at])) return quoted();
    const from = at;
    while (at < text.length && !ends.test(text[at]!)) at++;
    // What runs to the very end may go on.
    if (at >= text.length) cut = true;
    return at >= text.length ? undefined : text.slice(from, at).trim();
  };
  /** One value under `key`, or undefined when it stops before it is whole. */
  const value = (key: string, item: boolean, depth: number): Loose | undefined => {
    skip();
    if (text[at] === "{" || text[at] === "[") {
      return { item, key, value: "", raw: key, kids: inside(depth + 1) };
    }
    const found = scalar(/[,}\]\n]/);
    if (found === undefined) return undefined;
    const plain = found === "null" || found === "undefined" ? "" : found;
    return { item, key, value: plain, raw: key ? `${key}: ${plain}` : plain, kids: [] };
  };
  const inside = (depth: number): Loose[] => {
    const nodes: Loose[] = [];
    const list = text[at] === "[";
    const end = list ? "]" : "}";
    at++;
    while (at < text.length && depth < DEEPEST) {
      skip();
      if (text[at] === end) {
        at++;
        return nodes;
      }
      if (text[at] === ",") {
        at++;
        continue;
      }
      const start = at;
      let key = "";
      if (!list) {
        const name = scalar(/[:,}\n]/);
        skip();
        if (name === undefined || text[at] !== ":") {
          if (at === start) at++;
          continue;
        }
        key = name;
        at++;
      }
      const node = value(key, list, depth);
      if (node) nodes.push(node);
      if (at === start) at++;
    }
    cut = true;
    return nodes;
  };
  skip();
  if (text[at] !== "{" && text[at] !== "[") return null;
  const nodes = inside(0);
  return nodes.length === 0 ? null : { nodes, cut };
}

/** A list written on one line: `a, b, c`, or `a | b | c`. */
export function listed(text: string): Loose[] {
  const by = text.includes("|") ? /\s*\|\s*/ : text.includes(";") ? /\s*;\s*/ : /\s*,\s*/;
  return text
    .replace(/^\s*[[(]|[\])]\s*$/g, "")
    .split(by)
    .filter((one) => one.trim() !== "")
    .map((one) => leaf(one, true));
}
