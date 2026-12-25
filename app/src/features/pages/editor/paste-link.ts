// Pasting a web address.
//
// Over selected text it links that text to it, as in Notion. On an empty
// line, or inside a line of text, it goes in as a plain link and a small menu
// opens: Link keeps it (so does Esc), Bookmark (on an empty line) or Mention
// (in text) turns it into `[Title](address)` with the title of the web page,
// which is read only then. The address of a place in the vault ("Copy link to
// this location", kasten-links.ts) links text too, and at the caret goes in as
// a link with the name of the place. A copied link to one block
// (`[[Page#^name]]`) on an empty line goes in as a link too, and can show the
// block in its place. Anything else pastes as it always does.

import type { Ctx } from "@milkdown/kit/ctx";
import { Plugin } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { isKastenLink, parseKastenLink } from "../../../lib/kasten-links";
import { linksOf } from "./links";
import { pastedKey, type PastedLink, type PastedLinks, type PastedMeta } from "./paste-link-key";
import { openPasteMenu } from "./paste-link-menu";

/** A single http(s) or mailto address and nothing else. */
const ADDRESS = /^(?:https?:\/\/[^\s<>"]+|mailto:[^\s<>"]+)$/i;
const WEB = /^https?:\/\//i;

/** The address of a place in the vault and nothing else. */
const isPlace = (text: string) => !/\s/.test(text) && isKastenLink(text) && parseKastenLink(text) !== null;

export function linkSelection(view: EditorView, text: string): boolean {
  const url = text.trim();
  const { state } = view;
  const { from, to, empty, $from, $to } = state.selection;
  const link = state.schema.marks.link;
  if (empty || !link || !(ADDRESS.test(url) || isPlace(url)) || !$from.sameParent($to) || !$from.parent.isTextblock) return false;
  if (!$from.parent.type.allowsMarkType(link)) return false;
  view.dispatch(state.tr.addMark(from, to, link.create({ href: url })).scrollIntoView());
  return true;
}

/** A link to one block and nothing else, as "Copy link to this block" copies it. */
const BLOCK_LINK = /^\[\[([^[\]\n]*#\^[A-Za-z0-9-]+(?:\|[^[\]\n]*)?)\]\]$/;

let counter = 0;

/** Whether a line of its own is where the link went: an empty paragraph among the page's blocks, which a bookmark can fill. */
function onEmptyLine(view: EditorView): boolean {
  const { $from } = view.state.selection;
  const container = $from.depth === 1 || ["toggle", "callout", "column"].includes($from.node($from.depth - 1).type.name);
  return $from.parent.type.name === "paragraph" && $from.parent.content.size === 0 && container;
}

/** Pastes a web address at the caret as a plain link and offers to make it a bookmark or a mention; false when it is not one to offer. */
export function pasteAddress(view: EditorView, ctx: Ctx, text: string): boolean {
  const url = text.trim();
  const { state } = view;
  const { $from, empty } = state.selection;
  const link = state.schema.marks.link;
  if (!empty || !link || !WEB.test(url) || !ADDRESS.test(url) || !$from.parent.isTextblock || $from.parent.type.spec.code) return false;
  if (!$from.parent.type.allowsMarkType(link) || $from.marks().some((mark) => mark.type === link)) return false;
  const bookmark = onEmptyLine(view);
  const from = $from.pos;
  const pasted: PastedLink = { id: ++counter, from, to: from + url.length, url };
  view.dispatch(state.tr.insert(from, state.schema.text(url, [link.create({ href: url })])).setMeta(pastedKey, { add: pasted } satisfies PastedMeta).scrollIntoView());
  openPasteMenu(view, linksOf(ctx), pasted.id, bookmark ? "bookmark" : "mention");
  return true;
}

/** Pastes the address of a place in the vault at the caret as a link that reads as the place's name; false when it is not one. */
export function pastePlace(view: EditorView, ctx: Ctx, text: string): boolean {
  const href = text.trim();
  const { state } = view;
  const { $from, empty } = state.selection;
  const link = state.schema.marks.link;
  if (!empty || !link || !isPlace(href) || !$from.parent.isTextblock || $from.parent.type.spec.code) return false;
  if (!$from.parent.type.allowsMarkType(link) || $from.marks().some((mark) => mark.type === link)) return false;
  const name = linksOf(ctx).placeName?.(href);
  if (!name) return false;
  // What is typed next is not part of the link.
  view.dispatch(state.tr.insert($from.pos, state.schema.text(name, [link.create({ href })])).removeStoredMark(link).scrollIntoView());
  return true;
}

/** Pastes a link to a block on an empty line and offers to show the block there; false for anything else. */
export function pasteBlockLink(view: EditorView, ctx: Ctx, text: string): boolean {
  const value = BLOCK_LINK.exec(text.trim())?.[1];
  const { state } = view;
  const link = state.schema.nodes.wiki_link;
  if (!value || !link || !state.selection.empty || !onEmptyLine(view)) return false;
  const from = state.selection.from;
  const pasted: PastedLink = { id: ++counter, from, to: from + 1, url: value };
  view.dispatch(state.tr.insert(from, link.create({ value, embed: false })).setMeta(pastedKey, { add: pasted } satisfies PastedMeta).scrollIntoView());
  openPasteMenu(view, linksOf(ctx), pasted.id, "block");
  return true;
}

export const pasteLink = $prose(
  (ctx) =>
    new Plugin<PastedLinks>({
      key: pastedKey,
      state: {
        init: (): PastedLinks => new Map(),
        apply(tr, pasted) {
          const meta = tr.getMeta(pastedKey) as PastedMeta | undefined;
          let next: Map<number, PastedLink> | null = null;
          const change = () => (next ??= new Map(pasted));
          if (tr.docChanged) {
            // Each follows the edits around it, and is forgotten when its text is touched.
            for (const [id, one] of pasted) {
              const from = tr.mapping.mapResult(one.from, 1);
              const to = tr.mapping.mapResult(one.to, -1);
              if (from.deleted || to.deleted || to.pos - from.pos !== one.to - one.from) change().delete(id);
              else if (from.pos !== one.from || to.pos !== one.to) change().set(id, { ...one, from: from.pos, to: to.pos });
            }
          }
          if (meta && "add" in meta) change().set(meta.add.id, meta.add);
          else if (meta) change().delete(meta.forget);
          return next ?? pasted;
        },
      },
      props: {
        // Before the clipboard plugin, which would paste the address as text.
        handleDOMEvents: {
          paste(view, event) {
            if (!view.editable || event.clipboardData?.files.length) return false;
            const text = event.clipboardData?.getData("text/plain") ?? "";
            const taken = linkSelection(view, text) || pasteAddress(view, ctx, text) || pastePlace(view, ctx, text) || pasteBlockLink(view, ctx, text);
            if (!taken) return false;
            event.preventDefault();
            return true;
          },
        },
      },
    }),
);
