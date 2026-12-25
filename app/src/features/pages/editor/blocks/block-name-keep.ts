// A block keeps its name while it is edited (block-name.ts says what one is).
// A split leaves the name with the block that keeps the start, a copy takes
// none that the page has already, words typed behind a name go in front of it,
// and a name on a line of its own follows the block above it when that is moved
// and goes when that goes. What the file had when the page opened is left as it
// is, also where it says one name twice.

import type { Node } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { changedBlocks } from "../changed-span";
import { composing } from "../ui/ime";
import { holdsOnlyName, isName, isNameLine } from "./block-name";

interface Named {
  name: string;
  pos: number;
  line: boolean;
}

const key = new PluginKey<Named[]>("KASTEN_BLOCK_NAMES");

function scan(doc: Node, from = 0, to = doc.content.size): Named[] {
  const out: Named[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    if (isName(node) || isNameLine(node)) out.push({ name: String(node.attrs.name).toLowerCase(), pos, line: isNameLine(node) });
  });
  return out;
}

type Move = { from: number; to: number | null };

/** What a name in a line of words has to do: go to the end of the block it belongs to, or go away. */
function inLines(was: readonly Named[], now: readonly Named[], old: EditorState, doc: Node, map: (pos: number, side: -1 | 1) => number): Move[] {
  const moves: Move[] = [];
  const homes = new Map<Named, number>();
  for (const one of now) if (!one.line) homes.set(one, doc.resolve(one.pos).before());
  // A split: the name goes back to the block that kept the start, unless that start is empty now.
  for (const before of was) {
    if (before.line) continue;
    const start = map(old.doc.resolve(before.pos).start(), -1);
    const $start = doc.resolve(start);
    if (!$start.parent.isTextblock || $start.parentOffset > 0) continue;
    const home = $start.before();
    const block = $start.parent;
    const after = map(before.pos, 1);
    const own = now.find((n) => !n.line && n.name === before.name && n.pos === after);
    if (!own || homes.get(own) === home || homes.get(own)! < home) continue;
    if (block.content.size > 0 && !holdsOnlyName(block) && ["paragraph", "heading"].includes(block.type.name)) homes.set(own, home);
  }
  const taken = new Set<number>();
  for (const [one, home] of homes) {
    const block = doc.nodeAt(home)!;
    const fits = block.type.name === "paragraph" || block.type.name === "heading";
    if (!fits || taken.has(home)) moves.push({ from: one.pos, to: null });
    else if (home + block.nodeSize - 2 !== one.pos) moves.push({ from: one.pos, to: home + block.nodeSize - 1 });
    if (fits) taken.add(home);
  }
  return moves;
}

/** What a name on a line of its own has to do: go after the block it was under, or go with it. */
function underBlocks(was: readonly Named[], now: readonly Named[], old: EditorState, doc: Node, map: (pos: number, side: -1 | 1) => number): Move[] {
  const moves: Move[] = [];
  for (const before of was) {
    if (!before.line) continue;
    const above = old.doc.resolve(before.pos).nodeBefore;
    const pos = map(before.pos, 1);
    if (!above || !now.some((n) => n.line && n.pos === pos && n.name === before.name)) continue;
    const start = map(before.pos - above.nodeSize, 1);
    const end = map(before.pos, -1);
    if (start < end) {
      // Still there, if changed: something may stand between now.
      const last = doc.resolve(end).nodeBefore;
      if (end !== pos && last && !isNameLine(last) && doc.resolve(end).depth === doc.resolve(pos).depth) moves.push({ from: pos, to: end });
      continue;
    }
    const $pos = doc.resolve(pos);
    const next = $pos.nodeBefore;
    // Something else took its place, as "Turn into" does.
    if (next && pos - next.nodeSize >= map(before.pos - above.nodeSize, -1)) continue;
    let moved: number | null = null;
    doc.descendants((node, at) => {
      if (moved === null && node.isBlock && node.eq(above)) moved = at + node.nodeSize;
      return moved === null;
    });
    if (moved !== pos) moves.push({ from: pos, to: moved });
  }
  return moves;
}

/** Copies of a name that were not there before: the block that had it keeps it. */
function copies(was: readonly Named[], now: readonly Named[], map: (pos: number, side: -1 | 1) => number): Named[] {
  const count = (list: readonly Named[], name: string) => list.filter((n) => n.name === name).length;
  const kept = new Set(was.map((n) => `${n.name} ${map(n.pos, 1)}`));
  const out: Named[] = [];
  for (const name of new Set(now.map((n) => n.name))) {
    const spare = count(now, name) - Math.max(1, count(was, name));
    if (spare <= 0) continue;
    const all = now.filter((n) => n.name === name);
    const first = all.some((n) => kept.has(`${name} ${n.pos}`)) ? null : all[0];
    out.push(...all.filter((n) => n !== first && !kept.has(`${name} ${n.pos}`)).slice(-spare));
  }
  return out;
}

/** The step that puts the names right after `trs`, or null. */
function settle(trs: readonly Transaction[], old: EditorState, state: EditorState): Transaction | null {
  const was = key.getState(old) ?? [];
  const now = key.getState(state) ?? [];
  if (now.length === 0) return null;
  const map = (pos: number, side: -1 | 1) => trs.reduce((at, tr) => tr.mapping.map(at, side), pos);
  const gone = copies(was, now, map);
  const rest = now.filter((n) => !gone.includes(n));
  const moves = [...gone.map((n): Move => ({ from: n.pos, to: null })), ...inLines(was, rest, old, state.doc, map), ...underBlocks(was, rest, old, state.doc, map)];
  if (moves.length === 0) return null;
  const tr = state.tr;
  for (const { from, to } of moves) {
    const at = tr.mapping.map(from, 1);
    const node = tr.doc.nodeAt(at);
    if (!isName(node) && !isNameLine(node)) continue;
    if (to !== null) tr.insert(tr.mapping.map(to, -1), node!);
    const own = to === null ? at : tr.mapping.map(from, 1);
    tr.delete(own, own + node!.nodeSize);
  }
  return tr.docChanged ? tr : null;
}

/** Loading, and undo, put back what was: nothing is set right then. */
const asItWas = (tr: Transaction) => tr.getMeta("addToHistory") === false || tr.getMeta("history$") !== undefined;

/** The name is not seen, so the caret is at one place at the end of the words, not at two: the key acts as if the name were not there. */
function besideName(view: EditorView, event: KeyboardEvent): void {
  const { state } = view;
  const { selection } = state;
  if (!(selection instanceof TextSelection) || !selection.empty) return;
  const { $from } = selection;
  const to = (pos: number) => view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, pos)));
  if (["Enter", "Delete", "ArrowRight", "ArrowDown"].includes(event.key) && $from.textOffset === 0 && isName($from.nodeAfter) && !holdsOnlyName($from.parent)) to($from.pos + 1);
  else if (["Backspace", "ArrowLeft", "ArrowUp"].includes(event.key) && $from.textOffset === 0 && isName($from.nodeBefore)) to($from.pos - 1);
}

/** Backspace in a paragraph whose words are gone takes its name too; at the start of one under a named table or quote it goes
 * past the name, and Delete at the end of the words before one stops there. */
function acrossName(view: EditorView, event: KeyboardEvent): boolean {
  const { state } = view;
  const { selection, doc } = state;
  if (!(selection instanceof TextSelection) || !selection.empty) return false;
  const { $from } = selection;
  if (event.key === "Backspace" && $from.parentOffset === 0) {
    if (holdsOnlyName($from.parent)) view.dispatch(state.tr.delete($from.pos, $from.pos + 1));
    const line = $from.depth > 0 ? doc.resolve($from.before()).nodeBefore : null;
    if (!isNameLine(line)) return false;
    const tr = state.tr;
    const before = $from.before() - 1;
    if ($from.parent.content.size === 0 && $from.node(-1).childCount > 2) tr.delete($from.before(), $from.after());
    const near = TextSelection.findFrom(tr.doc.resolve(before), -1);
    if (near) tr.setSelection(near);
    view.dispatch(tr.scrollIntoView());
    return true;
  }
  if (event.key !== "Delete" || $from.parentOffset < $from.parent.content.size) return false;
  for (let depth = $from.depth; depth > 0; depth--) {
    const next = doc.resolve($from.after(depth)).nodeAfter;
    if (next) return isNameLine(next);
  }
  return false;
}

export const keepBlockNames = $prose(
  () =>
    new Plugin<Named[]>({
      key,
      state: {
        init: (_config, state) => scan(state.doc),
        apply(tr, names, _old, state) {
          if (!tr.docChanged) return names;
          const span = names.length === 0 ? changedBlocks(tr) : null;
          // A page without names is read only where it changed.
          return span && scan(state.doc, span.from, span.to).length === 0 ? names : scan(state.doc);
        },
      },
      appendTransaction: (trs, old, state) => (trs.some((tr) => tr.docChanged) && !trs.some(asItWas) ? settle(trs, old, state) : null),
      props: {
        handleDOMEvents: {
          keydown: (view, event) => {
            if (!view.editable || composing(event) || event.ctrlKey || event.metaKey || event.altKey || (event.shiftKey && event.key !== "Enter")) return false;
            besideName(view, event);
            if (!acrossName(view, event)) return false;
            event.preventDefault();
            return true;
          },
        },
      },
    }),
);
