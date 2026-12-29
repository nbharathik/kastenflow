// Ticking a to-do that repeats ("Water the plants every monday") writes its
// next one under it, and unticking it takes that one back while it is as it was
// written. The rule is `lib/repeat.ts`, as the core has it; this is the same
// change made on the page that is open, in one step with the tick.
//
// Only a tick counts: a change that flips one check box and nothing else. A
// page loaded again, an undo or a line turned into a done to-do writes nothing.

import { Fragment, type Node } from "@milkdown/kit/prose/model";
import { isHistoryTransaction } from "@milkdown/kit/prose/history";
import { Plugin, PluginKey, type Transaction } from "@milkdown/kit/prose/state";
import { $prose } from "@milkdown/kit/utils";

import { dayFrom } from "../../../lib/dates";
import { dueAt } from "../../../lib/due";
import { nextDay, repeatOf } from "../../../lib/repeat";
import { EVERY_MONTHS, goesOn, ownDay, ownDayOf, ownDayWords } from "../../../lib/repeat-tick";
import { insideOneBlock } from "./changed-span";
import { sourceText } from "./menus/source-text";
import { fromFile } from "./sections/key";

/** The to-do's own line as Markdown spells it. */
const lineOf = (item: Node): string => (item.firstChild?.type.name === "paragraph" ? sourceText(item.firstChild.content).split("\n")[0]! : "");

const targetOf = (value: unknown) => String(value).split("|")[0]!.split("#")[0]!.trim();

/** A paragraph with the day `old` it names changed to `day`, or `day` written at its end; null when the day is not in one piece. */
function onDay(paragraph: Node, old: string | null, day: string): Node | null {
  const { schema } = paragraph.type;
  const children: Node[] = [];
  paragraph.forEach((child) => void children.push(child));
  if (old === null) {
    const last = children.at(-1);
    if (last?.isText) children[children.length - 1] = schema.text(`${last.text!.trimEnd()} @${day}`, last.marks);
    else children.push(schema.text(` @${day}`));
    return paragraph.copy(Fragment.from(children));
  }
  // In the order the day is read: a link, `@day`, then `📅 day`.
  let at = children.findIndex((c) => c.type.name === "wiki_link" && !c.attrs.embed && targetOf(c.attrs.value) === old);
  if (at >= 0) children[at] = children[at]!.type.create({ ...children[at]!.attrs, value: day }, null, children[at]!.marks);
  else {
    const spot = (text: string) => (text.includes(`@${old}`) ? text.indexOf(`@${old}`) + 1 : text.includes("📅") ? text.indexOf(old, text.indexOf("📅")) : -1);
    at = children.findIndex((c) => c.isText && spot(c.text!) >= 0);
    if (at < 0) return null;
    const { text, marks } = children[at]!;
    const from = spot(text!);
    children[at] = schema.text(text!.slice(0, from) + day + text!.slice(from + old.length), marks);
  }
  return paragraph.copy(Fragment.from(children));
}

/** A paragraph with `words` written after the rule it ends in: "every month" is "every month on the 31st" from then on. */
function onOwnDay(paragraph: Node, words: string | undefined): Node {
  if (words === undefined) return paragraph;
  const children: Node[] = [];
  paragraph.forEach((child) => void children.push(child));
  const at = children.findLastIndex((c) => c.isText && EVERY_MONTHS.test(c.text!));
  if (at < 0) return paragraph;
  const { text, marks } = children[at]!;
  const end = EVERY_MONTHS.exec(text!)![0].length;
  children[at] = paragraph.type.schema.text(text!.slice(0, end) + words + text!.slice(end), marks);
  return paragraph.copy(Fragment.from(children));
}

/** The to-dos under the one that ends at `end`, one after the other in its list. */
function* below(doc: Node, end: number): Generator<{ text: string; done: boolean }> {
  for (let at = end; ; ) {
    const item = doc.resolve(at).nodeAfter;
    if (typeof item?.attrs.checked !== "boolean") return;
    yield { text: lineOf(item), done: item.attrs.checked };
    at += item.nodeSize;
  }
}

/** What is nested in a to-do that comes back: open again. One that repeats by itself has written its own next one, so the done one stays behind. */
function opened(node: Node): Node | null {
  if (node.type.name === "list_item" && node.attrs.checked === true) {
    if (repeatOf(lineOf(node)) !== null) return null;
    return node.type.create({ ...node.attrs, checked: false }, reopened(node), node.marks);
  }
  if (node.isTextblock || node.isLeaf) return node;
  const content = reopened(node);
  // A list that is empty now goes with what was in it.
  return content.childCount === 0 ? null : node.copy(content);
}

function reopened(node: Node): Fragment {
  const out: Node[] = [];
  node.forEach((child) => {
    const next = opened(child);
    if (next) out.push(next);
  });
  return Fragment.from(out);
}

/** The to-do `item` as it comes back on `day`; `own` is its day of the month, to be said where that month is too short for it. */
function copyOn(item: Node, day: string, own: number | null): Node | null {
  const text = lineOf(item);
  const line = onDay(onOwnDay(item.firstChild!, ownDayWords(text, day, own)?.words), dueAt(text)?.day ?? null, day);
  if (!line) return null;
  const rest = reopened(item);
  return item.type.create({ ...item.attrs, checked: false }, rest.replaceChild(0, line));
}

/** Where the one check box is that changed between two pages, or null when anything else did. */
function flipped(before: Node, after: Node): number | null {
  const at = before.content.findDiffStart(after.content);
  if (at === null) return null;
  const [was, is] = [before.nodeAt(at), after.nodeAt(at)];
  if (was?.type.name !== "list_item" || is?.type !== was.type) return null;
  if (typeof was.attrs.checked !== "boolean" || is.attrs.checked !== !was.attrs.checked || !was.content.eq(is.content)) return null;
  return before.content.size === after.content.size ? at : null;
}

const isTick = (tr: Transaction) => tr.docChanged && tr.steps.length === 1 && !isHistoryTransaction(tr) && !fromFile(tr) && tr.getMeta("addToHistory") !== false;

export const repeatTodo = $prose(
  () =>
    new Plugin({
      key: new PluginKey("KASTEN_REPEAT_TODO"),
      appendTransaction(trs, before, { doc, tr }) {
        if (trs.filter((t) => t.docChanged).length !== 1 || !trs.some(isTick)) return null;
        // Words typed or taken out tick nothing: there is no need to look for what changed.
        if (trs.every(insideOneBlock)) return null;
        const at = flipped(before.doc, doc);
        const item = at === null ? null : doc.nodeAt(at);
        if (at === null || !item) return null;
        const text = lineOf(item);
        const repeat = repeatOf(text);
        if (!repeat) return null;
        const due = dueAt(text)?.day ?? null;
        const end = at + item.nodeSize;
        if (item.attrs.checked) {
          const today = dayFrom(0);
          const day = nextDay(repeat, due, today);
          if (goesOn(text, day, below(doc, end))) return null;
          const next = copyOn(item, day, ownDay(due, today));
          return next && tr.insert(end, next);
        }
        // The one ticking wrote stands right under it, as it was written.
        const next = doc.resolve(end).nodeAfter;
        const day = next?.attrs.checked === false ? dueAt(lineOf(next))?.day : undefined;
        if (!next || !day || (due !== null && day <= due)) return null;
        const written = copyOn(item, day, ownDayOf(due, lineOf(next)));
        // A numbered list has renumbered it since.
        const same = written && item.type.create({ ...written.attrs, label: next.attrs.label }, written.content).eq(next);
        return same ? tr.delete(end, end + next.nodeSize) : null;
      },
    }),
);
