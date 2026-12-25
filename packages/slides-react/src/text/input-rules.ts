// What typing a space at the start of a paragraph does: `- ` and `* ` make a
// bullet item, `1. ` and `a. ` a numbered one, as Markdown habits and Google
// Slides do. `# `, `## ` and `> ` set the paragraph in the theme's style for a
// title, a subtitle and a quote; a closing `**`, `*`, `~~` or a back-tick marks the words it closes.

import type { ListStyle } from "@kasten-slides/wasm";
import { closeHistory } from "prosemirror-history";
import type { EditorState, Transaction } from "prosemirror-state";

import { attrsOf } from "./schema.ts";
import { caretMarks } from "./selection-info.ts";

const BULLET = /^[-*+•]$/;
const NUMBER = /^(\d{1,4})([.)])$/;
const LETTER = /^([a-z])([.)])$/;

/** The list a marker typed at the start of a paragraph stands for, or null when it is not one. */
export function listOfMarker(typed: string): { kind: "bullet" | "number"; style: ListStyle; start: number | null } | null {
  if (BULLET.test(typed)) return { kind: "bullet", style: "disc", start: null };
  const number = NUMBER.exec(typed);
  if (number) {
    const at = Number(number[1]);
    return { kind: "number", style: number[2] === ")" ? "decimalParen" : "decimal", start: at === 1 ? null : at };
  }
  const letter = LETTER.exec(typed);
  if (letter) {
    const char = letter[1] ?? "a";
    // `i.` is a Roman numeral; any other letter counts as the letters do.
    if (char === "i") return { kind: "number", style: "lowerRoman", start: null };
    const at = char.charCodeAt(0) - 96;
    return { kind: "number", style: "lowerAlpha", start: at === 1 ? null : at };
  }
  return null;
}

/**
 * The change a space typed at `from` makes: the marker typed before it is
 * removed and the paragraph becomes a list item. It is its own step of local
 * undo, so undoing it gives the marker back. Null when the space is just a space.
 */
export function listRule(state: EditorState, from: number, to: number, text: string): Transaction | null {
  if (text !== " " || from !== to) return null;
  const $from = state.doc.resolve(from);
  const paragraph = $from.parent;
  if (paragraph.type.name !== "paragraph") return null;
  const typed = paragraph.textBetween(0, $from.parentOffset);
  const found = listOfMarker(typed);
  if (!found) return null;
  // In a slot that makes bullets of its words the marker is a habit: it says which list, and is not one of the words. A number says so
  // only in the first item; further down it is somebody's number.
  const list = attrsOf(paragraph).list;
  if (list && (list !== "bullet" || (found.kind === "number" && $from.index(0) > 0))) return null;
  const tr = closeHistory(state.tr);
  tr.delete($from.start(), from);
  if (list === found.kind) return tr;
  tr.setNodeMarkup($from.before(), undefined, { ...paragraph.attrs, list: found.kind, listStyle: found.style === "disc" || found.style === "decimal" ? null : found.style, start: found.start, marginLeft: null, indent: null });
  return tr;
}

/** The text style a marker at the start of a paragraph stands for. */
const STYLES: Readonly<Record<string, string>> = { "#": "title", "##": "subtitle", ">": "quote" };

/** The change a space after `#`, `##` or `>` makes, where the theme has the style (`styles`): the marker goes and the paragraph is set in it. */
export function styleRule(state: EditorState, from: number, to: number, text: string, styles: readonly string[]): Transaction | null {
  if (text !== " " || from !== to) return null;
  const $from = state.doc.resolve(from);
  if ($from.parent.type.name !== "paragraph") return null;
  const style = STYLES[$from.parent.textBetween(0, $from.parentOffset, undefined, "\u0000")];
  if (style === undefined || !styles.includes(style)) return null;
  const tr = closeHistory(state.tr);
  tr.delete($from.start(), from);
  // A heading is no item of the list its slot makes.
  return tr.setNodeMarkup($from.before(), undefined, { ...$from.parent.attrs, style, list: null, listStyle: null, start: null });
}

/** What closes each kind of marked words, the longer marks first. The opening mark follows a space or a bracket, so sums and file names are left alone. */
const MARKED: readonly { mark: string; sign: string; before: RegExp }[] = [
  { mark: "bold", sign: "**", before: /(?:^|[\s([])\*\*([^\s*](?:[^*]*[^\s*])?)\*$/ },
  { mark: "strike", sign: "~~", before: /(?:^|[\s([])~~([^\s~](?:[^~]*[^\s~])?)~$/ },
  { mark: "italic", sign: "*", before: /(?:^|[\s([])\*([^\s*](?:[^*]*[^\s*])?)$/ },
  { mark: "code", sign: "`", before: /(?:^|[\s([])`([^`]+)$/ },
];

/** The change the last character of a closing mark makes: the marks go and the words between them are bold, italic, struck out or code. */
export function markRule(state: EditorState, from: number, to: number, text: string): Transaction | null {
  if (from !== to || text.length !== 1 || !"*~`".includes(text)) return null;
  const $from = state.doc.resolve(from);
  if ($from.parent.type.name !== "paragraph" || caretMarks(state).some((mark) => mark.type.name === "code")) return null;
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, "\u0000");
  for (const { mark, sign, before: pattern } of MARKED) {
    const type = state.schema.marks[mark];
    const words = sign.endsWith(text) ? pattern.exec(before)?.[1] : undefined;
    if (!type || words === undefined || words.includes("\u0000")) continue;
    // All of the closing mark but the character being typed is on the page already.
    const end = from - (sign.length - 1);
    const start = end - words.length;
    const tr = closeHistory(state.tr);
    if (end < from) tr.delete(end, from);
    tr.addMark(start, end, type.create());
    tr.delete(start - sign.length, start);
    return tr.removeStoredMark(type);
  }
  return null;
}
