// The block between two `---` lines at a note's top.

import { isMap, parseYaml, type YamlMap } from "./yaml";

/** A block longer than this (in characters) holds no properties a person wrote. It is not read, so that no note holds up the others. */
const LONGEST = 500_000;
const MARK = /^---[ \t]*$/;

/** A note's properties and its text. A block that never closes is part of the text; one that is not YAML, or far too long, reads as no properties. */
export function splitNote(source: string): { front: YamlMap; body: string } {
  const text = source.startsWith("\ufeff") ? source.slice(1) : source;
  const first = lineAt(text, 0);
  if (!MARK.test(first.line)) return { front: {}, body: text };
  for (let at = first.next; at < text.length; ) {
    const { line, next } = lineAt(text, at);
    if (MARK.test(line)) return { front: read(text.slice(first.next, at)), body: text.slice(next) };
    at = next;
  }
  return { front: {}, body: text };
}

function lineAt(text: string, from: number): { line: string; next: number } {
  const end = text.indexOf("\n", from);
  const line = text.slice(from, end < 0 ? text.length : end);
  return { line: line.endsWith("\r") ? line.slice(0, -1) : line, next: end < 0 ? text.length : end + 1 };
}

function read(source: string): YamlMap {
  if (source.length > LONGEST) return {};
  try {
    const value = parseYaml(source);
    return isMap(value) ? value : {};
  } catch {
    return {};
  }
}
