// Reads the lines of a widget into its parts and says what is wrong with them.

import type { Node, Scan } from "./lines";
import { scan } from "./lines";
import { isBox, isKnown, LIMITS, settingOf, VERSION } from "./table";
import type { Part, PartPath, Problem } from "./types";

export { isKnown } from "./table";

export interface Read {
  part: Part | null;
  problems: Problem[];
}

/** A slider's drag reads the same lines from several places, and Undo comes back to older ones. */
const KEPT = 200;
const kept = new Map<string, Read>();

export function read(source: string): Read {
  const known = kept.get(source);
  if (known) {
    kept.delete(source);
    kept.set(source, known);
    return known;
  }
  const fresh = readFresh(source);
  kept.set(source, fresh);
  if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
  return fresh;
}

const refuse = (text: string, line = 0): Read => ({ part: null, problems: [{ level: "refuse", text, line }] });

/** UTF-8 bytes, counted only when the length alone does not answer it. */
function tooLong(source: string): boolean {
  if (source.length > LIMITS.bytes) return true;
  return source.length * 3 > LIMITS.bytes && new TextEncoder().encode(source).length > LIMITS.bytes;
}

function readFresh(source: string): Read {
  if (tooLong(source)) return refuse("This widget is longer than 64 kB");
  const found = scan(source);
  const { root } = found;
  if (!root) return refuse("The first line names a part, such as “counter: Glasses of water”");
  const version = root.own.find((own) => own.key === "version");
  if (version && Number(version.value) >= VERSION + 1) return refuse("This widget was made for a newer version of the app", version.line);
  if (!anyKnown(root)) return refuse(`“${root.kind}” is not a part this app knows`, root.line);
  const problems: Problem[] = [];
  const part = partOf(root, [], problems);
  oddLines(found, problems);
  problems.sort((a, b) => a.line - b.line);
  return { part, problems };
}

function oddLines(found: Scan, problems: Problem[]): void {
  for (const line of found.odd) problems.push({ level: "note", text: "This line is not a setting: it needs a name, a colon and a value", line });
}

function partOf(node: Node, path: PartPath, problems: Problem[]): Part {
  const known = isKnown(node.kind);
  const note = (text: string, line = node.line) => problems.push({ level: "note", text, line });
  if (!known) note(node.kind === "" ? "A dash needs a part after it, such as “- text: Words”" : `“${node.kind}” is not a part this app knows`);
  const seen = new Set<string>();
  for (const { key, line } of known ? node.own : []) {
    const info = settingOf(node.kind, key);
    if (!info && !(key === "version" && path.length === 0)) note(`“${key}” is not a setting of “${node.kind}”`, line);
    if (info && !info.repeat && seen.has(key)) note(`“${key}” stands here twice; the first one counts`, line);
    seen.add(key);
  }
  if (known && node.parts.length > 0 && !isBox(node.kind)) note(`“${node.kind}” holds no parts; put them in a box`, node.parts[0]!.line);
  return {
    kind: node.kind,
    title: node.title,
    settings: node.own.map(({ key, value }) => ({ key, value })),
    parts: node.parts.map((child, index) => partOf(child, [...path, index], problems)),
    path,
  };
}

function anyKnown(node: Node): boolean {
  return isKnown(node.kind) || node.parts.some(anyKnown);
}
