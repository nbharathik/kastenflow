// Links by path, `[Rome](../Trips/rome.md)`, after a rename or a move, as
// kasten-core's links/paths.rs has them: each goes on leading where it led.
// Only the address changes, in the way it was written (`%20`, `<…>`, from the
// vault's folder, by name alone); words, headings, code and the web stay.

import { relativeLink } from "../../../lib/vault/assets";
import { isPagePath, withoutPageEnding } from "../../../lib/vault/note-name";
import { fenceAfter, type Fence } from "../links";

type Written = "bare" | "angle" | "html";
type Address = { start: number; end: number; how: Written };

const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const onWeb = (path: string) => /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(path);

/** Whether a backslash takes the character at `at` as it is. */
const escaped = (line: string, at: number) => /\\*$/.exec(line.slice(0, at))![0].length % 2 === 1;

/** The address that begins at `from`, and what follows it on the line. */
function addressAt(line: string, from: number): (Address & { rest: string }) | null {
  const start = from + /^\s*/.exec(line.slice(from))![0].length;
  if (line[start] === "<") {
    const end = line.indexOf(">", start);
    return end < 0 ? null : { start: start + 1, end, how: "angle", rest: line.slice(end + 1).trim() };
  }
  let end = start;
  for (let depth = 0; end < line.length && !/\s/.test(line[end]!); end++) {
    if (line[end] === "\\") end++;
    else if (line[end] === "(") depth++;
    else if (line[end] === ")" && depth-- === 0) break;
  }
  end = Math.min(end, line.length);
  return { start, end, how: "bare", rest: line.slice(end).trim() };
}

function inLine(line: string): Address[] {
  const out: Address[] = [];
  for (const { index } of line.matchAll(/\]\(/g)) {
    const found = escaped(line, index) ? null : addressAt(line, index + 2);
    if (found && /^[)"'(]/.test(found.rest)) out.push(found);
  }
  // `[name]: address`; `[^1]:` is a footnote, whose text is words.
  const definition = /^[> ]*\[(?!\^)[^\]]*\]:/.exec(line);
  const defined = definition && addressAt(line, definition[0].length);
  if (defined && /^(?:$|["'(])/.test(defined.rest)) out.push(defined);
  for (const { index, 0: tag } of line.matchAll(/<[^>]*>/g)) {
    for (const { index: at, 0: whole, 1: name } of tag.matchAll(/(\s(?:href|src)=["'])([^"']*)/g)) {
      const start = index + at + name!.length;
      out.push({ start, end: index + at + whole.length, how: "html" });
    }
  }
  // Not what is shown as code.
  const code = [...line.matchAll(/(?<![\\`])(`+)(?!`).*?(?<!`)\1(?!`)/g)].map((m) => [m.index, m.index + m[0].length] as const);
  return out.filter((a) => a.end > a.start && !code.some(([from, to]) => a.start < to && from < a.end)).sort((a, b) => a.start - b.start);
}

/** The addresses in `body` outside code. */
function addresses(body: string): Address[] {
  const out: Address[] = [];
  let fence: Fence | null = null;
  let offset = 0;
  // Code by its indent alone: four spaces after an empty line, outside a list.
  let [inText, inList] = [false, false];
  for (const line of body.split(/(?<=\n)/)) {
    const start = offset;
    offset += line.length;
    const [after, marker] = fenceAfter(fence, line.replace(/\r?\n$/, "").replace(/^[> ]*>\s?/, ""));
    fence = after;
    if (marker || fence) continue;
    if (line.trim() === "") {
      inText = false;
      continue;
    }
    if (/^(?: {4}|\t)/.test(line) && !inText && !inList) continue;
    if (/^\s*(?:[-*+]|\d+[.)])/.test(line)) inList = true;
    else if (/^\S/.test(line) && !inText) inList = false;
    inText = true;
    for (const a of inLine(line)) out.push({ ...a, start: start + a.start, end: start + a.end });
  }
  return out;
}

/** A part of an address as the name it stands for. */
function plain(part: string): string {
  const text = part.replace(/\\([!-/:-@[-`{-~])/g, "$1");
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** The path that `path` leads to from the page at `from`; null outside the vault. */
function lead(from: string, path: string): string | null {
  const parts = path.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part !== "..") parts.push(plain(part));
    else if (parts.pop() === undefined) return null;
  }
  return parts.length > 0 ? parts.join("/") : null;
}

/** From the page's folder, from the vault's with a `/` or without one, or by the file's name alone. */
type Way = "near" | "root" | "whole" | "name";

/** The files there are on one side of an op. */
export class PathFiles {
  private readonly notes = new Map<string, string>();
  private readonly named = new Map<string, string[]>();

  constructor(
    paths: readonly string[],
    private readonly other: (path: string) => boolean,
  ) {
    for (const path of paths) {
      this.notes.set(path.toLowerCase(), path);
      const name = nameOf(path).toLowerCase();
      this.named.set(name, [...(this.named.get(name) ?? []), path]);
    }
  }

  private note = (path: string) => this.notes.get(path.toLowerCase()) ?? this.notes.get(`${path.toLowerCase()}.md`);

  /** What `path`, in a link on the page at `from`, leads to. */
  find(from: string, path: string): { at: string; way: Way } | null {
    const near = lead(from, path);
    if (near === null) return null;
    const way = path.startsWith("/") ? "root" : "near";
    const note = this.note(near) ?? (this.other(near) ? near : undefined);
    if (note !== undefined) return { at: note, way };
    const whole = /^[/.]/.test(path) ? null : lead("", path);
    if (whole === null) return null;
    const known = this.note(whole);
    if (known !== undefined) return { at: known, way: "whole" };
    const named = this.named.get(whole.toLowerCase());
    return named?.length === 1 ? { at: named[0]!, way: "name" } : null;
  }
}

const encoded = (text: string, special: RegExp) => text.replace(special, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);

/** `to` in the way `was` was written: a folder both name keeps its own escapes. */
function spelled(to: string, was: string, how: Written): string {
  const own = new Map(was.split("/").map((part) => [plain(part), part]));
  const special = how === "angle" && !was.includes("%20") ? /[<>%#?\\]/g : how === "html" ? /[^\w\-.~!$*+,;=:@\u0080-\uffff]/g : /[^\w\-.~!$&'*+,;=:@\u0080-\uffff]/g;
  return to
    .split("/")
    .map((name) => own.get(name) ?? encoded(name, special))
    .join("/");
}

function follow(address: string, how: Written, before: PathFiles, after: PathFiles, moved: ReadonlyMap<string, string>, was: string, now: string): string | null {
  const cut = address.search(/[?#]/);
  const path = cut < 0 ? address : address.slice(0, cut);
  const led = path.trim() === "" || onWeb(path) ? null : before.find(was, path);
  if (!led) return null;
  const to = moved.get(led.at) ?? led.at;
  // One written from its page's folder is not left to be found by name, which few programs do.
  const there = (link: string) => {
    const found = after.find(now, link);
    return found?.at === to && (found.way === led.way || found.way === "near");
  };
  if (there(path)) return null;
  // A link that left the ending out does so still.
  const end = isPagePath(to) && !isPagePath(plain(path)) ? withoutPageEnding(to) : to;
  const near = () => {
    const text = spelled(relativeLink(now, end), path, how);
    return (path.startsWith("./") && !text.startsWith("../")) || onWeb(text) ? `./${text}` : text;
  };
  const text = led.way === "near" ? near() : led.way === "root" ? `/${spelled(end, path, how)}` : spelled(led.way === "name" ? nameOf(end) : end, path, how);
  const next = `${there(text) ? text : near()}${path.endsWith("/") ? "/" : ""}${cut < 0 ? "" : address.slice(cut)}`;
  return next === address ? null : next;
}

/** `body`, of the page that was at `was` and is at `now`, with each address that led to a file and would lead elsewhere
 * leading there again. One that led nowhere stays. Null when nothing changed. */
export function keepPaths(body: string, before: PathFiles, after: PathFiles, moved: ReadonlyMap<string, string>, was: string, now: string): string | null {
  let out = "";
  let last = 0;
  for (const { start, end, how } of addresses(body)) {
    const next = start < last ? null : follow(body.slice(start, end), how, before, after, moved, was, now);
    if (next === null) continue;
    out += body.slice(last, start) + next;
    last = end;
  }
  return last === 0 ? null : out + body.slice(last);
}
