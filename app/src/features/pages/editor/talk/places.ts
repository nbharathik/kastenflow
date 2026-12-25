// The sections of a talk in its page, as the slides count them: 0 is what
// stands before the first heading, and every heading of level 1 or 2 at the
// top level of the page begins the next one.

import type { Node } from "@milkdown/kit/prose/model";
import { Selection, TextSelection, type EditorState, type Transaction } from "@milkdown/kit/prose/state";

import type { TalkSpot } from "./api";
import { commentNode, commentOf, counts, isLook, lookWords, posOf, startsSection } from "./model";

/** Where the caret is, in sections and their blocks. */
export function spotOf({ doc, selection }: EditorState): TalkSpot {
  const at = Math.min(selection.$head.index(0), doc.childCount - 1);
  let section = 0;
  let block = 0;
  for (let i = 0; i <= at; i++) {
    const node = doc.child(i);
    if (startsSection(node)) {
      section++;
      block = 0;
    } else if (i < at && counts(node)) block++;
  }
  return { section, block };
}

/** The blocks of a section by number: its heading (-1 for section 0) and the one after its last; null when there is none. */
function sectionAt(doc: Node, section: number): { heading: number; end: number } | null {
  let seen = 0;
  let heading = section === 0 ? -1 : null;
  for (let i = 0; i < doc.childCount; i++) {
    if (!startsSection(doc.child(i))) continue;
    if (heading !== null) return { heading, end: i };
    if (++seen === section) heading = i;
  }
  return heading === null ? null : { heading, end: doc.childCount };
}

/** Where the caret goes for a section: after its heading, or at the start of one of its blocks. `pos` is where the block it lands in starts. */
export function placeOf(doc: Node, section: number, block?: number): { pos: number; selection: Selection } | null {
  const at = sectionAt(doc, section);
  if (!at) return null;
  if (block === undefined && at.heading >= 0) {
    const pos = posOf(doc, at.heading);
    return { pos, selection: TextSelection.create(doc, pos + doc.child(at.heading).nodeSize - 1) };
  }
  let index = Math.max(0, at.heading);
  let left = block ?? 0;
  for (let i = at.heading + 1; i < at.end; i++) {
    if (!counts(doc.child(i))) continue;
    index = i;
    if (left-- === 0) break;
  }
  const pos = posOf(doc, index);
  return { pos, selection: Selection.near(doc.resolve(doc.child(index).isAtom ? pos : pos + 1)) };
}

/** Keeps `look` for the `part`-th slide of a section, in the comment after its heading; null when that changes nothing. */
export function lookChange(state: EditorState, section: number, look: string | null, part: number): Transaction | null {
  const { doc, schema } = state;
  const at = sectionAt(doc, section);
  if (!at) return null;
  let old: number | null = null;
  for (let i = at.heading + 1; i < at.end && old === null; i++) if (isLook(doc.child(i))) old = i;
  const said = old === null ? null : commentOf(doc.child(old));
  const looks = said?.kind === "look" ? [...said.looks] : [];
  while (looks.length <= part) looks.push("");
  if ((looks[part] === "auto" ? "" : looks[part]) === (look ?? "")) return null;
  looks[part] = look ?? "";
  const words = lookWords(looks);
  const tr = state.tr;
  if (old === null) return words === null ? null : tr.insert(posOf(doc, at.heading + 1), commentNode(schema, words));
  const pos = posOf(doc, old);
  const end = pos + doc.child(old).nodeSize;
  return words === null ? tr.delete(pos, end) : tr.replaceWith(pos, end, commentNode(schema, words));
}
