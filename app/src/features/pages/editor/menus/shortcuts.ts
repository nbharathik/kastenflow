// Markdown-style typing shortcuts, as in Notion. Milkdown turns `- ` and `**x**`
// into what they mean; Kasten adds `[] ` and `[x] ` to-do, `> ` toggle, `" `
// quote and arrows for `->`, `<-`, `<->` and `=>`, and has its own rules where
// Milkdown's would swallow words or read arithmetic (`5 * 3 * 2`) as marks.

import { editorStateOptionsCtx, inputRulesCtx, schemaCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { markRule } from "@milkdown/kit/prose";
import { InputRule, textblockTypeInputRule, wrappingInputRule } from "@milkdown/kit/prose/inputrules";
import type { MarkType, Node } from "@milkdown/kit/prose/model";
import { TextSelection, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import { $inputRule } from "@milkdown/kit/utils";

import type { BlockKind } from "./catalog";
import { DIVIDER_META, inputRules } from "./input-rules";
import { isFixedText } from "./places";
import { chain, turnInto } from "./transform";

/** Milkdown's rules that Kasten replaces below, by their pattern. */
const DROPPED = new Set([
  // `> ` makes a toggle here, as in Notion.
  String.raw`^\s*>\s$`,
  // Left the divider selected, so that the words typed next were dropped.
  String.raw`^(?:---|___\s|\*\*\*\s)$`,
  // Read `5 * 3 * 2`, `a ** b ** c` and `~5 to ~6` as formatting.
  String.raw`(?:^|[^*])\*([^*]+)\*$`,
  String.raw`(?<![\w:/])(?:\*\*|__)([^*_]+?)(?:\*\*|__)(?![\w/])$`,
  String.raw`(?<![\w:/])(~{1,2})(.+?)\1(?!\w|\/)$`,
  // Knew no `[x] ` outside a list, no `1)`, no `c++` and no end to the `#`s.
  String.raw`^\[(?<checked>\s|x)\]\s$`,
  String.raw`^\s*(\d+)\.\s$`,
  "^```(?<language>[a-z]*)?[\\s\\n]$",
  String.raw`^(?<hashes>#+)\s$`,
  // Took a page link or an equation between the back ticks away.
  "(?:`)([^`]+)(?:`)$",
]);

/** Swaps Milkdown's input rules plugin for Kasten's, without the dropped rules. */
export function configureInputRules(ctx: Ctx): void {
  ctx.update(editorStateOptionsCtx, (prev) => (options) => {
    const next = prev(options);
    // `match` is public at runtime but left out of prosemirror-inputrules' types.
    const rules = ctx.get(inputRulesCtx).filter((rule) => !DROPPED.has((rule as unknown as { match: RegExp }).match.source));
    const plugins = next.plugins?.map((plugin) => ((plugin.spec as { isInputRules?: boolean }).isInputRules ? inputRules(rules) : plugin));
    return { ...next, plugins };
  });
}

/** A rule that turns the block into `kind` when its text starts with `pattern`. In a table's cell the text stays. */
const blockRule = (pattern: RegExp, kind: BlockKind, after?: (tr: Transaction, match: RegExpMatchArray) => Transaction) =>
  $inputRule(
    () =>
      new InputRule(pattern, (state, match, start, end) => {
        if (isFixedText(state.doc.resolve(start))) return null;
        const tr = chain(state, [turnInto(kind)], state.tr.delete(start, end));
        return tr && after ? after(tr, match) : tr;
      }),
  );

/** Ticks or opens the to-do around the caret, as its typed box says. */
function setTick(tr: Transaction, match: RegExpMatchArray): Transaction {
  const { $from } = tr.selection;
  const item = $from.node(-1);
  const checked = (match[1] ?? "").toLowerCase() === "x";
  return item.type.name === "list_item" && item.attrs.checked !== checked ? tr.setNodeMarkup($from.before(-1), undefined, { ...item.attrs, checked }) : tr;
}

export const todoInputRule = blockRule(/^\[([ xX]?)\]\s$/, "todo", setTick);
export const toggleInputRule = blockRule(/^>\s$/, "toggle");
export const quoteInputRule = blockRule(/^"\s$/, "quote");

/** `> [!tip] ` makes a callout, as Obsidian and GitHub write one. The `> ` has made a toggle by then. */
export const calloutInputRule = $inputRule(
  () =>
    new InputRule(/^\[!([A-Za-z][\w-]*)\]([+-]?)\s$/, (state, match, start, end) => {
      const { callout, callout_title } = state.schema.nodes;
      const $start = state.doc.resolve(start);
      const toggle = $start.node(-1);
      if (!callout || !callout_title || $start.parent.type.name !== "toggle_title") return null;
      const pos = $start.before(-1);
      const title = callout_title.create(null, $start.parent.content.cut(end - $start.start()));
      const body: Node[] = [];
      toggle.forEach((child, _offset, index) => void (index > 0 && body.push(child)));
      const tr = state.tr.replaceWith(pos, pos + toggle.nodeSize, callout.create({ kind: match[1]!, fold: match[2] ?? "" }, [title, ...body]));
      return tr.setSelection(TextSelection.create(tr.doc, pos + 2));
    }),
);

/** `---` draws a divider above the line, and writing goes on in the line. */
export const dividerInputRule = $inputRule(
  () =>
    new InputRule(/^(---|___\s|\*\*\*\s)$/, (state, _match, start, end) => {
      const $start = state.doc.resolve(start);
      const hr = state.schema.nodes.hr;
      const line = $start.before();
      if (!hr || $start.parent.type.name !== "paragraph" || isFixedText($start) || !$start.node(-1).canReplaceWith($start.index(-1), $start.index(-1), hr)) return null;
      const tr = state.tr.delete(start, end).insert(line, hr.create());
      return tr.setSelection(TextSelection.create(tr.doc, line + 2)).setMeta(DIVIDER_META, true).scrollIntoView();
    }),
);

/** `rule`, except where there can only be text: a table's cell, a title. */
function whereBlocksGo(rule: InputRule): InputRule {
  const { match, handler } = rule as unknown as { match: RegExp; handler: (state: EditorState, match: RegExpMatchArray, start: number, end: number) => Transaction | null };
  return new InputRule(match, (state, found, start, end) => (isFixedText(state.doc.resolve(start)) ? null : handler(state, found, start, end)));
}

/** `1. ` and `1) ` start a numbered list, or go on with the one above. */
export const numberedInputRule = $inputRule((ctx) =>
  whereBlocksGo(wrappingInputRule(
    /^\s*(\d{1,9})[.)]\s$/,
    ctx.get(schemaCtx).nodes.ordered_list!,
    (match) => ({ order: Number(match[1]) }),
    (match, node) => node.childCount + Number(node.attrs.order) === Number(match[1]),
  )),
);

export const headingInputRule = $inputRule((ctx) => whereBlocksGo(textblockTypeInputRule(/^(#{1,6})\s$/, ctx.get(schemaCtx).nodes.heading!, (match) => ({ level: match[1]!.length }))));

export const codeInputRule = $inputRule((ctx) => whereBlocksGo(textblockTypeInputRule(/^```([\w+#.-]*)[\s\n]$/, ctx.get(schemaCtx).nodes.code_block!, (match) => ({ language: match[1] ?? "" }))));

/** Formats the words between two marks that hug them; marks with a space beside them, or in the middle of a word, are text. */
const hugging = (pattern: RegExp, mark: string, attrs?: (match: RegExpMatchArray) => Record<string, unknown>) =>
  $inputRule((ctx) => {
    const type = ctx.get(schemaCtx).marks[mark] as MarkType;
    return markRule(pattern, type, attrs ? { getAttr: attrs } : {});
  });

export const markRules = [
  hugging(/(?<![\w*\\])\*(?![*\s])([^*]*[^*\s])\*$/, "emphasis", () => ({ marker: "*" })),
  hugging(/(?<![\w:/*\\])\*\*(?![*\s])([^*]*[^*\s])\*\*$/, "strong", () => ({ marker: "*" })),
  hugging(/(?<![\w:/\\])__(?![_\s])([^_]*[^_\s])__$/, "strong", () => ({ marker: "_" })),
  hugging(/(?<![\w:/~\\])~~(?![~\s])((?:[^~]|~(?!~))*?[^~\s])~~$/, "strike_through"),
  hugging(/`([^`\ufffc]+)`$/, "inlineCode"),
  hugging(/(?<![=\\])==(?![=\s])((?:[^=]|=(?!=))*?[^=\s])==$/, "highlight"),
];

const inCode = (state: EditorState, pos: number) => state.doc.resolve(pos).marks().some((m) => m.type.name === "inlineCode");

/** Replaces the typed characters with a symbol, outside inline code. */
const symbolRule = (pattern: RegExp, symbol: string) =>
  $inputRule(
    () =>
      new InputRule(pattern, (state, match, start, end) => {
        if (inCode(state, start)) return null;
        const keep = match[1] ?? "";
        return state.tr.insertText(keep + symbol, start, end);
      }),
  );

/** `<->` arrives as `←` and `>`, the first two characters having become an arrow already; `<--` is no arrow after all, as `-->` is none. */
export const arrowRules = [
  symbolRule(/()←-$/, "<--"),
  symbolRule(/()(?:<-|←)>$/, "↔"),
  symbolRule(/(^|[^<-])->$/, "→"),
  symbolRule(/(^|[^-])<-$/, "←"),
  symbolRule(/(^|[^=<>!])=>$/, "⇒"),
];

/** Typing `]]` after `[[Title` makes the link, as when picked from the menu. */
export const wikiLinkInputRule = $inputRule(
  () =>
    new InputRule(/(!?)\[\[([^[\]\n\ufffc]+)\]\]$/, (state, match, start, end) => {
      const type = state.schema.nodes.wiki_link;
      if (!type || inCode(state, start)) return null;
      return state.tr.replaceWith(start, end, type.create({ value: match[2]!, embed: match[1] === "!" }));
    }),
);
