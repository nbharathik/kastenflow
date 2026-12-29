// An address typed in the text is a link at once, and its link is always the
// address as it stands: a letter added or taken out changes where it goes. The
// file reads the same way, so the page shows what a reopen would. A link with
// words of its own is left alone.

import type { MarkType, Node } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import { AddMarkStep } from "@milkdown/kit/prose/transform";
import { $prose } from "@milkdown/kit/utils";

import { fromFile } from "../sections/key";

const ADDRESS = /(?<![\p{L}\p{N}@/.])(?:https?:\/\/[\p{L}\p{N}]|www\.[\p{L}\p{N}-]+\.[\p{L}\p{N}])[^\s<>"'`|\\[\]\uFFFC]*/giu;
const MAIL = /(?<![\p{L}\p{N}@/:._+-])[a-z0-9][a-z0-9._+-]*@(?:[a-z0-9-]+\.)+[a-z]{2,}(?![\p{L}\p{N}@_-])/giu;

/** Whether `href` is where the address `words` goes: as it stands, or as the file's readers complete one that says no kind (`www.…`, a mail address). */
export const leadsTo = (words: string, href: string): boolean => words === href || `http://${words}` === href || `mailto:${words}` === href;

/** The addresses in `text` and where each goes, without the full stop, comma or bracket after one. */
export function addressesIn(text: string): { from: number; to: number; href: string }[] {
  const web = [...text.matchAll(ADDRESS)].map((found) => {
    let url = found[0];
    for (;;) {
      const open = url.split("(").length;
      const next = url.replace(/[.,;:!?*_~]+$/, "");
      url = next.endsWith(")") && next.split(")").length > open ? next.slice(0, -1) : next;
      if (url === next) break;
    }
    return { from: found.index, to: found.index + url.length, href: /^www\./i.test(url) ? `http://${url}` : url };
  });
  if (!text.includes("@")) return web;
  const mail = [...text.matchAll(MAIL)].map((found) => ({ from: found.index, to: found.index + found[0].length, href: `mailto:${found[0]}` }));
  // `https://example.com/?to=me@example.com` is one address.
  return [...web, ...mail.filter((one) => !web.some((other) => one.from < other.to && other.from < one.to))];
}

/** Whether `block` holds a link that is just its own address, `href`. */
function hadOwn(block: Node, link: MarkType, href: string): boolean {
  let words = "";
  block.forEach((node) => {
    if (node.isText && link.isInSet(node.marks)?.attrs.href === href) words += node.text;
  });
  return leadsTo(words, href);
}

/** Links the addresses in the lines that `trs` changed the text of; null when there is nothing to do. */
export function followAddresses(trs: readonly Transaction[], before: EditorState, state: EditorState): Transaction | null {
  const { link, inlineCode } = state.schema.marks;
  if (!link || trs.some((tr) => tr.getMeta("history$") !== undefined || fromFile(tr))) return null;
  // Where the text changed, in the page as it is now. Marks alone change no text: a link taken off stays off.
  const changed: { from: number; to: number }[] = [];
  trs.forEach((tr, t) =>
    tr.steps.forEach((step, s) =>
      step.getMap().forEach((_from, _to, start, end) => {
        const rest = [tr.mapping.slice(s + 1), ...trs.slice(t + 1).map((later) => later.mapping)];
        changed.push({ from: rest.reduce((pos, m) => m.map(pos, -1), start), to: rest.reduce((pos, m) => m.map(pos, 1), end) });
      }),
    ),
  );
  if (changed.length === 0) return null;
  const back = trs.reduceRight<(pos: number) => number>((next, tr) => (pos) => next(tr.mapping.invert().map(pos)), (pos) => pos);
  // A link just given to words is meant, whatever they say.
  const given = trs.some((one) => one.steps.some((step) => step instanceof AddMarkStep && step.mark.type === link));
  const tr = state.tr;
  const seen = new Set<number>();
  for (const range of changed) {
    state.doc.nodesBetween(Math.max(0, range.from - 1), Math.min(state.doc.content.size, range.to + 1), (block, pos) => {
      if (!block.isTextblock) return true;
      if (seen.has(pos) || block.type.spec.code || !block.type.allowsMarkType(link)) return false;
      seen.add(pos);
      const text = block.textBetween(0, block.content.size, "\n", "\uFFFC");
      const found = addressesIn(text);
      const old = before.doc.resolve(Math.min(before.doc.content.size, Math.max(0, back(pos + 1))));
      if (!given) dropStale(tr, block, pos, found, link, (href) => hadOwn(old.parent, link, href), changed);
      for (const { from, to, href } of found) {
        const [start, end] = [pos + 1 + from, pos + 1 + to];
        if (!changed.some((c) => c.from <= end && c.to >= start)) continue;
        // In code that is still being typed.
        if (text.slice(0, from).split("`").length % 2 === 0) continue;
        // The links on it now, whole: one may reach past the address when a space was typed into it.
        let [first, last, mine] = [start, end, true];
        block.forEach((node, offset) => {
          const [a, b] = [pos + 1 + offset, pos + 1 + offset + node.nodeSize];
          if (b <= start || a >= end) return;
          if (inlineCode?.isInSet(node.marks)) mine = false;
          const own = link.isInSet(node.marks);
          if (!own || own.attrs.href === href) return;
          if (!hadOwn(old.parent, link, String(own.attrs.href))) mine = false;
          [first, last] = [Math.min(first, a), Math.max(last, b)];
        });
        if (!mine) continue;
        if (first === start && last === end && allLinked(block, from, to, link, href)) continue;
        tr.removeMark(first, last, link).addMark(start, end, link.create({ href }));
      }
      return false;
    });
  }
  return tr.docChanged ? tr.setStoredMarks(state.storedMarks) : null;
}

/** Takes the link off words that were an address and are none any more, such as `me@example.` with its last letters deleted. */
function dropStale(tr: Transaction, block: Node, pos: number, found: readonly { from: number; to: number }[], link: MarkType, wasOwn: (href: string) => boolean, changed: readonly { from: number; to: number }[]): void {
  block.forEach((node, offset) => {
    const href = node.isText ? (link.isInSet(node.marks)?.attrs.href as string | undefined) : undefined;
    if (!href || leadsTo(node.text!, href)) return;
    const [from, to] = [offset, offset + node.nodeSize];
    // Words put in the place of an address, such as its page's title, keep the link they came with.
    if (changed.some((c) => c.from <= pos + 1 + from && c.to >= pos + 1 + to)) return;
    if (found.some((one) => one.from < to && from < one.to) || !changed.some((c) => c.from <= pos + 1 + to && c.to >= pos + 1 + from) || !wasOwn(href)) return;
    tr.removeMark(pos + 1 + from, pos + 1 + to, link);
  });
}

function allLinked(block: Node, from: number, to: number, link: MarkType, href: string): boolean {
  let all = true;
  block.nodesBetween(from, to, (node) => {
    if (link.isInSet(node.marks)?.attrs.href !== href) all = false;
  });
  return all;
}

export const addresses = $prose(() => new Plugin({ key: new PluginKey("KASTEN_ADDRESSES"), appendTransaction: followAddresses }));
