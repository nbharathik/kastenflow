// The file of an animation: an ordinary SVG that shows a still picture, with the program in its `<metadata>`. Any program that shows
// SVG shows the picture; nothing in it runs. This reads and writes it exactly as the vault's own code does (both are held to the same
// examples in `fixtures/animations/`): a change writes only the part it changes, and settings this version does not know are kept.

import { cleanStill } from "./clean";
import { cdata, escapeXml, findAttribute, findElement, fromCdata, type Span, XmlFault } from "./xml";

/** What an animation's file ends with. */
export const EXTENSION = ".animation.svg";
export const isAnimationPath = (path: string): boolean => path.toLowerCase().split(/[?#]/)[0]!.endsWith(EXTENSION);

const NAMESPACE = "https://nbharathik.github.io/kastenflow/animation";
const VERSION = 1;

/** The largest of each part. */
export const LIMITS = { code: 200_000, settings: 1_000_000, still: 4_000_000, file: 5_000_000, side: 4096, leastSide: 100, steps: 60, inputs: 30 } as const;

/** Where the `value` of a table was read, so newer numbers can be brought in: a table of a page (`page` is the page's id, which a rename
 * keeps, or its path when it has none; `index` counts its tables from 0; `heading` is the one above it), or the rows of a tag. */
export type InputSource = { kind: "table"; page: string; index: number; heading?: string } | { kind: "tag"; tag: string };

/** Something the program is given: words, a number, a table (CSV) or a picture. Held in the file, or a file of `assets/`. */
export interface AnimationInput {
  name: string;
  kind: "text" | "number" | "table" | "picture";
  value?: string;
  asset?: string;
  label?: string;
  /** Beside a `value`, which stays what the program is given: every reader works without looking here. */
  from?: InputSource;
}

/** A step as it was found when the program last ran: what a list or an export can say without running it. */
export interface StepInfo {
  name: string;
  /** The moment it begins, in seconds. */
  at: number;
  seconds: number;
  /** It goes on with the next step by itself, without a click. */
  auto?: boolean;
  notes?: string;
}

/** The settings of an animation. Fields that are not listed are kept as they are. */
export interface AnimationSettings {
  title: string;
  /** What the picture shows, for people who cannot see it. */
  description?: string;
  width?: number;
  height?: number;
  /** Whether it starts by itself where it is shown, or on a click. */
  start?: "auto" | "click";
  loop?: boolean;
  /** How long a film is of what goes on by itself. */
  seconds?: number;
  inputs?: AnimationInput[];
  steps?: StepInfo[];
  /** The code and the moment the still was drawn from. */
  still?: { of: string; step: number; time: number };
  [other: string]: unknown;
}

export interface AnimationFile {
  settings: AnimationSettings;
  code: string;
  /** The still picture, as the inside of the SVG. */
  still: string;
  width: number;
  height: number;
}

export class AnimationFault extends Error {}

const SETTINGS_ORDER = ["title", "description", "width", "height", "start", "loop", "seconds", "inputs", "steps", "still"];

/** The settings as they stand in a file: a line to a key, the known ones first. `]]>` cannot stand in them. */
export function settingsText(settings: AnimationSettings): string {
  const out: Record<string, unknown> = {};
  for (const key of SETTINGS_ORDER) if (settings[key] !== undefined) out[key] = settings[key];
  for (const key of Object.keys(settings)) if (!(key in out) && settings[key] !== undefined) out[key] = settings[key];
  return JSON.stringify(out, null, 2).replace(/\]\]>/g, "]]\\u003e");
}

const fault = (why: string): AnimationFault => new AnimationFault(why);

function checkedSide(value: unknown, usual: number): number {
  if (value === undefined) return usual;
  if (typeof value !== "number" || !Number.isFinite(value) || value < LIMITS.leastSide || value > LIMITS.side) throw fault(`The width and height of an animation are between ${LIMITS.leastSide} and ${LIMITS.side}.`);
  return Math.round(value);
}

/** Why settings cannot be used, or nothing. */
export function checkSettings(settings: AnimationSettings): void {
  if (typeof settings.title !== "string" || !settings.title.trim() || /[\n\r]/.test(settings.title) || settings.title.length > 200) throw fault("An animation needs a title on one line.");
  checkedSide(settings.width, 960);
  checkedSide(settings.height, 540);
  if (settings.start !== undefined && settings.start !== "auto" && settings.start !== "click") throw fault("start is auto or click.");
  const inputs = settings.inputs ?? [];
  if (!Array.isArray(inputs) || inputs.length > LIMITS.inputs) throw fault(`An animation has at most ${LIMITS.inputs} inputs.`);
  const names = new Set<string>();
  for (const input of inputs) {
    if (!input || typeof input.name !== "string" || !/^[A-Za-z_$][\w$]{0,59}$/.test(input.name)) throw fault("An input has a name of letters, digits and _, such as sales.");
    if (names.has(input.name)) throw fault(`Two inputs are called ${input.name}.`);
    names.add(input.name);
    if (!["text", "number", "table", "picture"].includes(input.kind)) throw fault(`The input ${input.name} is text, number, table or picture.`);
    if ((input.value === undefined) === (input.asset === undefined)) throw fault(`The input ${input.name} needs either a value or a file of assets/.`);
    if (input.value !== undefined && typeof input.value !== "string") throw fault(`The value of the input ${input.name} is written as text.`);
    if (input.asset !== undefined && (typeof input.asset !== "string" || !input.asset.startsWith("assets/") || /(?:^|\/)\.\.?(?:\/|$)|[\\:]/.test(input.asset))) throw fault(`The input ${input.name} names a file of assets/.`);
  }
}

/** XML cannot hold some characters at all; a program can write them as `\u0000`. */
function checkCode(code: string): void {
  if (code.length > LIMITS.code) throw fault("The code of an animation is at most 200 KB.");
  // eslint-disable-next-line no-control-regex
  const bad = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/.exec(code);
  if (bad) throw fault("The code holds a character a file cannot keep. Write it as an escape such as \\u0007.");
}

interface Parts {
  settings: Span;
  code: Span;
  metadata: Span;
}

function partsOf(text: string): Parts {
  if (text.length > LIMITS.file) throw fault("This animation is too large.");
  try {
    if (!/^\ufeff?\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/.test(text)) throw fault("This is not an SVG picture.");
    const [settings, code] = [findElement(text, "kasten:settings"), findElement(text, "kasten:code")];
    // A drawing program may keep a `<metadata>` of its own in the same file.
    const metadata = settings && findElement(text, "metadata", (at) => at.start < settings.start && at.end > settings.end);
    if (!settings || !code || !metadata) throw fault("This picture holds no animation.");
    return { settings, code, metadata };
  } catch (error) {
    if (error instanceof XmlFault) throw fault(`This file is not a readable picture. ${error.message}.`);
    throw error;
  }
}

/** Reads a file. Throws an `AnimationFault` in plain words when it is not an animation. */
export function readAnimation(text: string): AnimationFile {
  const parts = partsOf(text);
  let settings: AnimationSettings;
  try {
    settings = JSON.parse(fromCdata(text.slice(parts.settings.innerFrom, parts.settings.innerTo))) as AnimationSettings;
  } catch {
    throw fault("The settings of this animation cannot be read.");
  }
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw fault("The settings of this animation cannot be read.");
  if (typeof settings.title !== "string" || !settings.title.trim()) settings.title = "Animation";
  const code = fromCdata(text.slice(parts.code.innerFrom, parts.code.innerTo));
  const end = text.lastIndexOf("</svg");
  return { settings, code, still: text.slice(parts.metadata.end, end).trim(), width: checkedSide(settings.width, 960), height: checkedSide(settings.height, 540) };
}

/** Whether a text is an animation's file. */
export function isAnimation(text: string): boolean {
  try {
    readAnimation(text);
    return true;
  } catch {
    return false;
  }
}

const headOf = (settings: AnimationSettings): string => {
  const [w, h] = [checkedSide(settings.width, 960), checkedSide(settings.height, 540)];
  const about = settings.description?.trim();
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:kasten="${NAMESPACE}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img">\n<title>${escapeXml(settings.title.trim())}</title>\n${about ? `<desc>${escapeXml(about)}</desc>\n` : ""}`;
};

/** The picture shown until the program has been drawn once. */
export function emptyStill(settings: AnimationSettings): string {
  const [w, h] = [checkedSide(settings.width, 960), checkedSide(settings.height, 540)];
  return `<rect id="paper" width="${w}" height="${h}" fill="#ffffff"/>\n<text x="${w / 2}" y="${h / 2}" font-family="Inter, Helvetica, Arial, sans-serif" font-size="30" text-anchor="middle" fill="#64615c">${escapeXml(settings.title.trim())}</text>`;
}

/** A whole new file. The still is cleaned: nothing that runs or points outside is kept. */
export function writeAnimation(file: { settings: AnimationSettings; code: string; still?: string }): string {
  checkSettings(file.settings);
  checkCode(file.code);
  const still = file.still === undefined ? emptyStill(file.settings) : cleanStill(file.still);
  const text = `${headOf(file.settings)}<metadata>\n<kasten:animation version="${VERSION}">\n<kasten:settings>${cdata(settingsText(file.settings))}</kasten:settings>\n<kasten:code language="js">${cdata(file.code)}</kasten:code>\n</kasten:animation>\n</metadata>\n${still}\n</svg>\n`;
  if (text.length > LIMITS.file) throw fault("This animation is too large.");
  return text;
}

/** What to change in a file. Settings are merged; one that is null is taken out. */
export interface AnimationEdit {
  code?: string;
  settings?: { [key: string]: unknown };
  still?: string;
}

/** The top of a file with what changed in the settings: the name, the words about it and the size stand there as well, where every other
 * program reads them. Whatever else another program keeps there stays as it is. */
function editHead(text: string, before: AnimationSettings, next: AnimationSettings): string {
  let out = text;
  const put = (from: number, to: number, words: string): void => {
    out = out.slice(0, from) + words + out.slice(to);
  };
  const [was, now] = [before, next].map((s) => ({ w: checkedSide(s.width, 960), h: checkedSide(s.height, 540), title: s.title.trim(), about: s.description?.trim() ?? "" })) as [Head, Head];
  const root = (): Span => findElement(out, "svg", (_, depth) => depth === 0)!;
  const child = (name: string): Span | null => findElement(out, name, (_, depth) => depth === 1);
  /** Other words in an element, its own tag as it is. */
  const say = (at: Span, name: string, words: string): void => {
    if (at.innerFrom < at.end) put(at.innerFrom, at.innerTo, escapeXml(words));
    else put(at.start, at.end, `<${name}>${escapeXml(words)}</${name}>`);
  };
  for (const [name, value, changed] of [
    ["width", now.w, now.w !== was.w],
    ["height", now.h, now.h !== was.h],
    ["viewBox", `0 0 ${now.w} ${now.h}`, now.w !== was.w || now.h !== was.h],
  ] as const) {
    if (!changed) continue;
    const at = findAttribute(out, root(), name);
    put(at.from, at.to, at.known ? String(value) : ` ${name}="${value}"`);
  }
  if (now.title !== was.title) {
    const at = child("title");
    if (at) say(at, "title", now.title);
    else put(root().innerFrom, root().innerFrom, `\n<title>${escapeXml(now.title)}</title>`);
  }
  if (now.about !== was.about) {
    const at = child("desc");
    if (at && now.about) say(at, "desc", now.about);
    else if (at) put(at.start, at.end + (out[at.end] === "\n" ? 1 : 0), "");
    else {
      const after = child("title")?.end ?? root().innerFrom;
      put(after, after, `\n<desc>${escapeXml(now.about)}</desc>`);
    }
  }
  return out;
}
interface Head {
  w: number;
  h: number;
  title: string;
  about: string;
}

/** The file with a change made: every part that is not named stays byte for byte. */
export function editAnimation(text: string, edit: AnimationEdit): string {
  let out = text;
  const before = readAnimation(text);
  if (edit.still !== undefined) {
    const { metadata } = partsOf(out);
    const still = cleanStill(edit.still);
    if (still.length > LIMITS.still) throw fault("The still picture is too large.");
    out = `${out.slice(0, metadata.end)}\n${still}\n${out.slice(out.lastIndexOf("</svg"))}`;
  }
  if (edit.code !== undefined && edit.code !== before.code) {
    checkCode(edit.code);
    const { code } = partsOf(out);
    out = out.slice(0, code.innerFrom) + cdata(edit.code) + out.slice(code.innerTo);
  }
  if (edit.settings) {
    const next: AnimationSettings = { ...before.settings };
    for (const [key, value] of Object.entries(edit.settings)) {
      if (value === null) delete next[key];
      else if (value !== undefined) next[key] = value;
    }
    checkSettings(next);
    const words = settingsText(next);
    if (words.length > LIMITS.settings) throw fault("The settings and inputs of this animation are too large. Keep large tables in a file of assets/.");
    const { settings } = partsOf(out);
    out = editHead(out.slice(0, settings.innerFrom) + cdata(words) + out.slice(settings.innerTo), before.settings, next);
  }
  if (out.length > LIMITS.file) throw fault("This animation is too large.");
  return out;
}

/** What a program is given for its inputs: numbers as numbers, everything else as it is written. */
export function inputValues(file: Pick<AnimationFile, "settings">, assets: Record<string, string> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const { name, kind, value, asset } of file.settings.inputs ?? []) {
    const words = value ?? (asset !== undefined ? assets[asset] : undefined);
    if (words !== undefined) out[name] = kind === "number" ? Number(words) || 0 : words;
  }
  return out;
}

/** What a still is drawn from: the code and what its inputs say. In hex, the first 16 signs of a SHA-256. */
export async function drawnFrom(file: Pick<AnimationFile, "code" | "settings">): Promise<string> {
  const words = [file.code, ...(file.settings.inputs ?? []).map((i) => `\u0000${i.name}\u0000${i.kind}\u0000${i.value ?? i.asset ?? ""}`)].join("");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(words));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

/** Whether the still shows what the program draws now. */
export async function stillIsFresh(file: AnimationFile): Promise<boolean> {
  return file.settings.still?.of === (await drawnFrom(file));
}

/** The still by itself, as an SVG picture without the program. */
export const stillSvg = (file: AnimationFile, still = file.still): string => `<svg xmlns="http://www.w3.org/2000/svg" width="${file.width}" height="${file.height}" viewBox="0 0 ${file.width} ${file.height}">${still}</svg>`;
