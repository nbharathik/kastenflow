// Copy and paste. Text is read as Markdown, as the page's file is; HTML from
// other apps is tidied first; Ctrl+Shift+V pastes the words alone.

import { schemaCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { Fragment, Slice, type Node, type Schema } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { milkdownCodec } from "../milkdown-codec";
import { pasteTime } from "../paste-big";
import { copiedText, copySerializer, inTheirList } from "./copy";
import { asOneLine, fitted, holdsOneLine, isList } from "./fit";
import { tabbedRows, tableOf } from "./tables";
import { isOwnHtml, languageName, tidyHtml } from "./tidy-html";

/** The words alone: a paragraph for every paragraph, a line break for every line. */
function plainLines(schema: Schema, text: string): Fragment {
  const { paragraph, hardbreak } = schema.nodes;
  const blocks = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split(/\n[ \t]*\n+/);
  return Fragment.fromArray(
    blocks.map((block) => {
      const kids: Node[] = [];
      block.split("\n").forEach((line, i) => {
        if (i > 0) kids.push(hardbreak!.create());
        if (line) kids.push(schema.text(line));
      });
      return paragraph!.create(null, kids);
    }),
  );
}

function read(ctx: Ctx, text: string): Fragment {
  const schema = ctx.get(schemaCtx);
  const rows = tabbedRows(text);
  if (rows) return Fragment.from(tableOf(schema, rows));
  const codec = milkdownCodec(ctx);
  const blocks = codec.parse(text).filter((node) => !codec.isBlank?.(node));
  // Something Markdown shows nothing for, such as a link's address on its own, is still the words that were copied.
  return blocks.length > 0 ? Fragment.fromArray(blocks) : plainLines(schema, text);
}

/** The language a code editor says its text is in; null when the text is not from one. */
function editorLanguage(data: DataTransfer | null): string | null {
  const said = data?.getData("vscode-editor-data");
  if (!said) return null;
  try {
    const { mode } = JSON.parse(said) as { mode?: unknown };
    // Markdown and plain text are read as they are when copied from anywhere.
    return typeof mode === "string" && !/^(markdown|plaintext)$/i.test(mode) ? languageName(mode) : null;
  } catch {
    return null;
  }
}

/** Text from a code editor: a block of code, or a word of code in a sentence. */
function pasteCode(view: EditorView, text: string, language: string): void {
  const { state } = view;
  const { code_block } = state.schema.nodes;
  const code = text.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  const mark = state.schema.marks.inlineCode;
  const inLine = holdsOneLine(state.selection.$from) || (!code.includes("\n") && state.selection.$from.parent.content.size > 0);
  const slice = inLine
    ? new Slice(Fragment.from(state.schema.text(code.replace(/\s*\n\s*/g, " ").trim() || " ", mark ? [mark.create()] : [])), 0, 0)
    : new Slice(Fragment.from(code_block!.create({ language }, code ? state.schema.text(code) : null)), 0, 0);
  view.dispatch(state.tr.replaceSelection(slice).scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"));
}

export const clipboardPlugin = $prose((ctx) => {
  const schema = ctx.get(schemaCtx);
  // Whether the HTML being read now came from another app: its ends then fit themselves to the line.
  let foreign = false;
  return new Plugin({
    key: new PluginKey("KASTEN_CLIPBOARD"),
    props: {
      transformPastedHTML(html) {
        foreign = !isOwnHtml(html);
        return foreign ? tidyHtml(html) : html;
      },
      // A big paste goes in piece by piece, each read as a small one is.
      clipboardTextParser: (text, _$context, plain) => new Slice(plain && !pasteTime() ? plainLines(schema, text) : read(ctx, text), 0, 0),
      // By now the editor has opened both ends as far as they go. A block dragged within the page keeps its own.
      transformPasted(slice, view, plain) {
        const list = slice.openStart === 0 && slice.openEnd === 0 && isList(slice.content.firstChild);
        const refit = foreign || plain || list;
        foreign = false;
        return refit ? fitted(slice.content, view.state.selection.$from) : slice;
      },
      handlePaste(view, event, slice) {
        const { state } = view;
        const { $from } = state.selection;
        if ($from.parent.type.spec.code) return false;
        const text = event.clipboardData?.getData("text/plain") ?? "";
        const language = text ? editorLanguage(event.clipboardData) : null;
        const asked = (view as unknown as { input: { shiftKey: boolean } }).input.shiftKey;
        if (language !== null && !asked) {
          pasteCode(view, text, language);
          return true;
        }
        if (!holdsOneLine($from) || slice.content.size === 0) return false;
        const line = new Slice(asOneLine(schema, slice, $from.parent.type.name.endsWith("title")), 0, 0);
        view.dispatch(state.tr.replaceSelection(line).scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"));
        return true;
      },
      transformCopied: (slice, view) => inTheirList(slice, view.state.selection.$from.parent),
      clipboardSerializer: copySerializer(schema),
      clipboardTextSerializer: (slice) => copiedText(ctx, slice),
    },
  });
});
