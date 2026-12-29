// Changes the lines of a widget. Only the bytes of what changed become other
// ones: line ends, remarks, unknown settings and their order stay.

import type { Line, Node } from "./lines";
import { nodeAt, scan } from "./lines";
import { read } from "./read";
import { isBox } from "./table";
import type { Changes, PartPath } from "./types";

/** Puts `text` in place of what stands between two places. */
interface Edit {
  from: number;
  to: number;
  text: string;
}

/** A value stays on its own line, whatever is in it. */
function flat(value: string): string {
  // eslint-disable-next-line no-control-regex -- these are the marks that end a line somewhere
  return value.replace(/[\n\r\u000b\u000c\u0085\u2028\u2029]+/g, " ").trim();
}

function eolOf(source: string): string {
  return /\r?\n/.exec(source)?.[0] ?? "\n";
}

function applied(source: string, edits: Edit[]): string {
  // From the back, so that the places before stay right; at one place what is taken out goes before what is put in.
  const ordered = edits.map((edit, order) => ({ ...edit, order })).sort((a, b) => b.from - a.from || b.to - a.to || b.order - a.order);
  return ordered.reduce((text, { from, to, text: put }) => text.slice(0, from) + put + text.slice(to), source);
}

/** Whole lines put in where `at` begins; a last line without its end gets one. */
function insertion(source: string, at: number, lines: readonly string[]): Edit {
  const eol = eolOf(source);
  const open = at > 0 && !source.slice(0, at).endsWith("\n");
  const text = lines.join(eol);
  return { from: at, to: at, text: open ? eol + text : text + eol };
}

/** The spaces of a line inside a part whose own line begins with `lead`. */
function deeper(lead: string): string {
  return lead + (lead.includes("\t") ? "\t" : "  ");
}

/** The lines and the part at `path`; nothing of a widget that cannot be drawn, which nobody could see change. */
function find(source: string, path: PartPath) {
  if (!read(source).part) return null;
  const { lines, root } = scan(source);
  const node = nodeAt(root, path);
  return node && { lines, root, node };
}

export function change(source: string, path: PartPath, changes: Changes): string {
  const found = find(source, path);
  if (!found) return source;
  const { lines, node } = found;
  const edits: Edit[] = [];
  const added: string[] = [];
  // New settings stand after the part's own, before the parts in it.
  const first = node.parts[0]?.line ?? Infinity;
  const stays = (key: string) => !Object.entries(changes).some(([name, wanted]) => wanted === null && name.trim().toLowerCase() === key);
  const above = node.own.filter((own) => own.line < first && stays(own.key));
  const end = lines[above[above.length - 1]?.line ?? node.line]!.next;
  const sample = above[0] && lines[above[0].line]!;
  const lead = sample ? /^\s*/.exec(source.slice(sample.start, sample.end))![0] : node.up ? deeper(node.lead) : node.lead;
  for (const [name, wanted] of Object.entries(changes)) {
    const key = name.trim().toLowerCase();
    if (key === "title") {
      const title = typeof wanted === "string" ? flat(wanted) : flat(wanted?.join(" ") ?? "");
      if (title === "" && node.title !== "") edits.push({ from: node.kindEnd, to: node.to, text: "" });
      else if (title !== node.title) edits.push(put(source, node.from, node.to, title));
      continue;
    }
    if (!/^[^\s:#-][^:\n\r]*$/.test(key)) continue;
    const values = (wanted === null ? [] : typeof wanted === "string" ? [wanted] : wanted).map(flat);
    const own = node.own.filter((setting) => setting.key === key);
    own.forEach((setting, index) => {
      const value = values[index];
      const line = lines[setting.line]!;
      if (value === undefined) edits.push({ from: line.start, to: line.next, text: "" });
      else if (value !== setting.value) edits.push(put(source, setting.from, setting.to, value));
    });
    const more = values.slice(own.length).map((value) => `${lead}${key}: ${value}`.trimEnd());
    const last = own[own.length - 1];
    if (more.length > 0 && last) edits.push(insertion(source, lines[last.line]!.next, more));
    else added.push(...more);
  }
  if (added.length > 0) edits.push(insertion(source, end, added));
  const next = applied(source, edits);
  // A last line taken away leaves no line end the block did not have.
  return !/\n$/.test(source) && edits.length > 0 ? next.replace(/\r?\n$/, "") : next;
}

/** A value in place of the old one, with a colon and a space before it where there were none. */
function put(source: string, from: number, to: number, value: string): Edit {
  if (value === "" || from < to && source.slice(from, to).trim() !== "") return { from, to, text: value };
  return { from, to, text: source[from - 1] === ":" ? ` ${value}` : `: ${value}` };
}

/** The lines of a part to put in, moved to where its `- ` begins. */
function moved(text: string, lead: string): string[] {
  const { lines, root } = scan(text);
  if (!root) return [];
  return lines
    .slice(root.line)
    .map(({ start, end }) => text.slice(start, end).trimEnd())
    // A line of back ticks would end the block the widget stands in.
    .filter((line) => line !== "" && !/^\s*(?:```|~~~)/.test(line))
    .map((line, index) => (index === 0 ? `${lead}- ${line.trimStart().replace(/^-\s+/, "")}` : `${lead}  ${line}`));
}

/** Puts a part, as the lines of a widget, at the end of the parts of `into`. */
export function addPart(source: string, into: PartPath, text: string): string {
  const found = find(source, into);
  if (!found || !isBox(found.node.kind)) return source;
  const { lines, node } = found;
  const last = node.parts[node.parts.length - 1];
  const fresh = moved(text, last?.lead ?? (node.up ? deeper(node.lead) : node.lead));
  if (fresh.length === 0) return source;
  return applied(source, [insertion(source, lines[(last ?? node).last]!.next, fresh)]);
}

export function removePart(source: string, path: PartPath): string {
  const found = path.length === 0 ? null : find(source, path);
  if (!found) return source;
  const { lines, node } = found;
  const next = applied(source, [{ from: lines[node.line]!.start, to: lines[node.last]!.next, text: "" }]);
  return /\n$/.test(source) ? next : next.replace(/\r?\n$/, "");
}

/** A part's own lines, set to begin with other spaces. */
function blockAt(source: string, lines: readonly Line[], node: Node, lead: string): string[] {
  return lines.slice(node.line, node.last + 1).map(({ start, end }) => {
    const line = source.slice(start, end);
    return line.startsWith(node.lead) ? lead + line.slice(node.lead.length) : line;
  });
}

/** Changes places with the part before (-1) or after (1). */
export function movePart(source: string, path: PartPath, by: -1 | 1): string {
  const index = path[path.length - 1];
  const found = index === undefined ? null : find(source, path);
  if (!found || index === undefined) return source;
  const { lines, node } = found;
  const other = node.up?.parts[index + by];
  if (!other) return source;
  const [a, b] = by < 0 ? [other, node] : [node, other];
  const span = (node: Node) => ({ from: lines[node.line]!.start, to: lines[node.last]!.end });
  const eol = eolOf(source);
  return applied(source, [
    { ...span(a), text: blockAt(source, lines, b, a.lead).join(eol) },
    { ...span(b), text: blockAt(source, lines, a, b.lead).join(eol) },
  ]);
}
