// The whiteboards, decks and diagrams a saved setup keeps, for the browser
// preview, worked the way the core works them (engine/setup_things.rs): a
// board and a deck with the project's name and folder as placeholders, a
// diagram as it is, and links between what is kept leading to the copies.

import type { SetupThing } from "../../../lib/vault/project-types";

/** The most whiteboards, decks and diagrams a setup keeps together. */
export const MAX_THINGS = 40;

interface Kind {
  kind: SetupThing["kind"];
  word: string;
  words: string;
  folder: string;
  ext: string;
}

export const THING_KINDS: readonly Kind[] = [
  { kind: "board", word: "whiteboard", words: "whiteboards", folder: "boards", ext: ".canvas" },
  { kind: "deck", word: "deck", words: "decks", folder: "decks", ext: ".deck" },
  { kind: "diagram", word: "diagram", words: "diagrams", folder: "diagrams", ext: ".drawio" },
];

export const thingKind = (path: string): Kind | undefined => THING_KINDS.find((k) => path.endsWith(k.ext));

/** Those in the project's folder; the ones directly in it or in one of its own folders start ticked. */
export function thingsOf(all: readonly { path: string; title: string }[], folder: string): SetupThing[] {
  const prefix = `projects/${folder}/`;
  return THING_KINDS.flatMap((kind) =>
    all
      .filter((t) => t.path.startsWith(prefix) && t.path.endsWith(kind.ext))
      .sort((a, b) => (a.path < b.path ? -1 : 1))
      .map((t) => ({ path: t.path, title: t.title, kind: kind.kind, included: t.path.slice(prefix.length).split("/").length <= 2 })),
  );
}

/** Where a kept file was, and where it goes in the setup. */
export interface KeptFile {
  path: string;
  rel: string;
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Code and web addresses, which may only look like a path of the vault. */
const STAYS = /(^(?:```|~~~)[\s\S]*?(?:^(?:```|~~~)|$(?![\s\S]))|`[^`\n]+`|https?:\/\/[^\s)\]>"']+)/m;

/** `text` with every path of a kept file, and the bare name of a kept board, deck or diagram in a link, leading to its copy; not in code or a web address. */
export function followKept(text: string, kept: readonly KeptFile[]): string {
  // Every second piece is one that stays.
  return text
    .split(STAYS)
    .map((piece, i) => (i % 2 === 1 ? piece : follow(piece, kept)))
    .join("");
}

function follow(text: string, kept: readonly KeptFile[]): string {
  let out = text;
  // A page or a slide may show a diagram by its picture, which goes along.
  const all = kept.flatMap((k) => (k.path.endsWith(".drawio") ? [{ path: `${k.path}.svg`, rel: `${k.rel}.svg` }, k] : [k]));
  for (const { path, rel } of all) {
    const to = `projects/{{slug}}/${rel}`;
    const whole = (old: string, now: string) => {
      out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}_.-])${escaped(old)}(?![\\p{L}\\p{N}_%-]|\\.[\\p{L}\\p{N}])`, "gu"), () => now);
    };
    whole(path, to);
    if (path.endsWith(".md")) whole(path.slice(0, -3), to.slice(0, -3));
    else {
      const name = path.slice(path.lastIndexOf("/") + 1);
      out = out.replace(new RegExp(`\\[\\[${escaped(name)}(?=[\\]|#\\\\])`, "g"), () => `[[${to}`);
    }
  }
  return out;
}

const WORDS = new Set(["text", "t", "title", "label", "notes"]);
const CODE = new Set(["code", "script", "html", "css"]);

/** `{{project}}` for the project's name in what a person reads, never in a path, an id or a setting. */
function untitled(value: unknown, project: string): unknown {
  if (Array.isArray(value)) return value.map((v) => untitled(v, project));
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, typeof v === "string" ? (WORDS.has(key) ? v.split(project).join("{{project}}") : v) : untitled(v, project)]));
}

/** The strings of a board or a deck with their links followed; the code in it stays. */
function followed(value: unknown, kept: readonly KeptFile[], key = ""): unknown {
  if (typeof value === "string") return CODE.has(key) ? value : followKept(value, kept);
  if (Array.isArray(value)) return value.map((v) => followed(v, kept, key));
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, followed(v, kept, k)]));
}

/** A board's or a deck's text as a setup holds it; `nth` tells one deck's id from another's. */
export function heldJson(text: string, path: string, nth: number, project: string, kept: readonly KeptFile[]): string {
  const doc: unknown = followed(JSON.parse(text), kept);
  const out = ([...project].length >= 3 ? untitled(doc, project) : doc) as Record<string, unknown>;
  if (path.endsWith(".deck") && typeof out.id === "string") out.id = `d-{{id8:k${nth}}}`;
  return `${JSON.stringify(out, null, 2)}\n`;
}
