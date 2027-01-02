// Kasten's page editor: Milkdown Crepe with Kasten's wiki-links, the
// escaping fix, and Notion's blocks and menus.

import { CrepeBuilder } from "@milkdown/crepe/builder";
import { cursor } from "@milkdown/crepe/feature/cursor";
import { imageBlock as crepeImageBlock } from "@milkdown/crepe/feature/image-block";
import { linkTooltip } from "@milkdown/crepe/feature/link-tooltip";
import { editorViewCtx, editorViewOptionsCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { clipboard as milkdownClipboard } from "@milkdown/kit/plugin/clipboard";
import { indentConfig } from "@milkdown/kit/plugin/indent";
import { listener } from "@milkdown/kit/plugin/listener";
import { uploadPlugin } from "@milkdown/kit/plugin/upload";
import { syncHeadingIdPlugin, syncListOrderPlugin } from "@milkdown/kit/preset/commonmark";
import { keepTableAlignPlugin } from "@milkdown/kit/preset/gfm";
import type { Node } from "@milkdown/kit/prose/model";
import { EditorView } from "@milkdown/kit/prose/view";

import { aloudPlugin } from "../../aloud/mark";
import { annotationPaint } from "../../annotations/paint";
import { commentMarks } from "../comments/comment-marks";
import { changeDrawing } from "../../changes/draw-plugin";
import { agentActionsCtx, agentMarks, NOTHING as NO_AGENT, type AgentActions } from "./blocks/agent-marks";
import { aiPlugin } from "./ai/ai";
import { trackedPlugin } from "./ai/tracked";
import { findPlugin } from "./find/find";
import { citePlugin } from "./cite/decorate";
import { calloutSchema, calloutTitleSchema, remarkCallout, wrapInCalloutCommand } from "./blocks/callout";
import { calloutView } from "./blocks/callout-view";
import { animationBlock } from "./blocks/animation-block";
import { imageBlock } from "./blocks/image-block";
import { mathBlockInputRule, mathBlockSchema, mathInlineInputRule, mathInlineSchema, mathKeymap } from "./blocks/math";
import { remarkKastenMath, remarkMathSyntax } from "./blocks/math-remark";
import { mathBlockView, mathEditing, mathInlineView } from "./blocks/math-view";
import { bgColorSchema, remarkColor, textColorSchema } from "./blocks/color";
import { remarkToggle, toggleSchema, toggleTitleSchema, toggleTitleView, wrapInToggleCommand } from "./blocks/toggle";
import { columns } from "./columns";
import { pagesViews } from "./pages-view";
import { setTableLinks, tables } from "./tables";
import { toggleView } from "./blocks/toggle-view";
import { remarkUnderline, underlineSchema } from "./blocks/underline";
import { aloneLinks } from "./blocks/alone";
import { pickLinks } from "./pick-links/plugin";
import { dividerView } from "./blocks/divider-view";
import { codeView } from "./blocks/code-view";
import { blockNameLineSchema, blockNameSchema, remarkBlockName } from "./blocks/block-name";
import { keepBlockNames } from "./blocks/block-name-keep";
import { typeAfterPicked } from "./blocks/inline-picked";
import { besideEmbeds } from "./menus/beside-embed";
import { listOrder } from "./blocks/list-order";
import { configureCellBreaks, remarkCellBreaks } from "./blocks/cell-breaks";
import { highlightSchema, remarkHighlight } from "./blocks/highlight";
import { openLinkKeys } from "./blocks/open-link";
import { pictureFields } from "./blocks/picture-fields";
import { typedAddress } from "./blocks/typed-address";
import { linkEndsAtItsEnd, linkInputRule } from "./blocks/link";
import { emptyLine, listItemSpacing, remarkEmptyTodo } from "./blocks/list-item";
import { listItemView } from "./blocks/list-item-view";
import { atDateInputRule, atDatesPlugin } from "./blocks/at-dates";
import { wikiLinkView } from "./blocks/wikilink-view";
import { freshWords } from "./fresh-words";
import { foldKeyCtx, smartCtx, smartPageCtx } from "./sections/key";
import { sectionsPlugin, smartDecorations } from "./sections/sections";
import { clipboardPlugin } from "./clipboard";
import { carryBlocks } from "./clipboard/carry";
import { configureTextEscaping } from "./escaping";
import { fileProviderCtx, filesOf, type FileProvider } from "./files";
import { keepFocus } from "./keep-focus";
import { linkProviderCtx, NO_LINKS, type LinkProvider } from "./links";
import { configureMarkdownStyle } from "./markdown-style";
import { codeLanguagePicker } from "./menus/code-language";
import { blockRangePlugin } from "./menus/block-range";
import { gutter } from "./menus/gutter";
import { blockHandle } from "./menus/handle";
import { notionKeymap } from "./menus/keymap";
import { embedSpots } from "./menus/embed-spot";
import { setBlockAsker } from "./menus/block-ask";
import { setBlockLinkCopier } from "./menus/block-link";
import { setLocationCopier } from "./menus/location-link";
import { linkSpace } from "./menus/link-space";
import { setBlockMover } from "./move-out/mover";
import { mentionMenu } from "./menus/mention";
import { placeholder } from "./menus/placeholder";
import { fileLinks } from "./file-links";
import { repeatTodo } from "./repeat-todo";
import { bigPasteBusy, onBigPaste, pasteBig } from "./paste-big";
import { dropPages } from "./drop-pages";
import { pasteFiles } from "./paste-files";
import { pasteLink } from "./paste-link";
import { configurePageHistory } from "./page-history";
import { hearChanges, pageChanges } from "./page-changes";
import { writeMeanwhile } from "./paste-meanwhile";
import { linkPictures, onPictures, pastePictures, picturesBusy } from "./paste-pictures";
import { templatePickerCtx } from "./template-pick";
import { addresses } from "./menus/addresses";
import { arrowRules, calloutInputRule, codeInputRule, configureInputRules, dividerInputRule, headingInputRule, markRules, numberedInputRule, quoteInputRule, todoInputRule, toggleInputRule, wikiLinkInputRule } from "./menus/shortcuts";
import { tabKeys } from "./menus/structure-keys";
import { slashMenu } from "./menus/slash";
import { selectionToolbar } from "./menus/toolbar-view";
import { menusCloseWithEditor } from "./ui/close-with-editor";
import { configureUndoSteps } from "./undo-steps";
import { shareSchema, stateFor } from "./shared-schema";
import { talk } from "./talk";
import { shallowBlocks } from "./too-deep";
import { askBlockPlace } from "./widgets/ask-place";
import { remarkWidget, widgetSchema } from "./widgets/node";
import { widgetKeys, widgetView } from "./widgets/view";
import { webPictures } from "./web-pictures";
import { remarkWikiLink, wikiLinkSchema } from "./wikilink";

/** What an editor is given of the page it holds. Everything in it goes when the page does (see `openIn`). */
export interface KastenCrepeOptions {
  /** Called 200 ms after the last change of the document. Loading a note is not one. */
  onUpdate?: (ctx: Ctx, doc: Node) => void;
  /** Called with true when a large paste begins to go in, and with false once it is in and `onUpdate` has had all of it. Between the
   * two, `onUpdate` comes only now and then. */
  onArriving?: (arriving: boolean) => void;
  /** The pages `[[links]]` point at; none by default. */
  links?: LinkProvider;
  /** Where pasted and dropped files are kept, and pictures are shown from;
   * without it, pictures are links only. */
  files?: FileProvider;
  /** What the badge on an agent's writing can do; nothing by default. */
  agent?: AgentActions;
  /** Opens the template gallery to fill the page, offered as "Template…"
   * in the slash menu while the page is empty; none by default. */
  onTemplate?: () => void;
  /** Which page this is, for the sections folded in it, which are kept per
   * page: its note id, or its path while it is a draft. None keeps no folds. */
  foldKey?: string;
  /** Draws the page's sections as slide-like cards (the page's `layout:
   * sections`) from the start; `setSmart` changes it later. */
  smart?: boolean;
  /** Called when "/smart page" turns the sections layout on, so the page can keep it. */
  onSmartPage?: () => void;
  /** A page only to read: nothing in it can be written, from its first frame on, and no menu offers to. */
  readOnly?: boolean;
}

const noUploads = () => Promise.reject(new Error("This editor keeps no files; paste a link instead."));

/** The caret keeps this far from the bars above and below the page, and what is typed at the end stays at a comfortable height. */
const ROOM = { top: 48, bottom: 96, left: 0, right: 0 };

/** What a screen reader says of the text. Tab does not leave it, so the way out is said; one only read is plain content. */
const spoken = (editable: boolean): Record<string, string> =>
  editable ? { role: "textbox", "aria-multiline": "true", "aria-label": "Text", "aria-description": "Escape, then Tab, leaves the text" } : {};

/** How an editor's views are made: what every page in it has in common. */
const madeAs = new WeakMap<CrepeBuilder, { root: HTMLElement; props: ConstructorParameters<typeof EditorView>[1] }>();

/** The view an editor has now. */
export const viewOf = (crepe: CrepeBuilder): EditorView => crepe.editor.ctx.get(editorViewCtx);

/** Gives the editor the page it holds from now on, or (with nothing given) takes the last one's away. */
function setPage(ctx: Ctx, options: KastenCrepeOptions): void {
  ctx.set(linkProviderCtx.key, options.links ?? NO_LINKS);
  ctx.set(fileProviderCtx.key, options.files ?? null);
  ctx.set(agentActionsCtx.key, options.agent ?? NO_AGENT);
  ctx.set(templatePickerCtx.key, options.onTemplate ?? null);
  ctx.set(foldKeyCtx.key, options.foldKey ?? null);
  ctx.set(smartCtx.key, options.smart ?? false);
  ctx.set(smartPageCtx.key, options.onSmartPage ?? null);
}

/** Has the page hear of what happens in `view`, which shows it and nothing else until it is destroyed. */
function followPage(crepe: CrepeBuilder, view: EditorView, { links, onUpdate, onArriving }: KastenCrepeOptions): void {
  const { ctx } = crepe.editor;
  // While a large paste goes in a part at a time, or pictures that came with one are being kept, the page is not
  // written after each step: it is written when all is in, and now and then when that takes long.
  const arriving = () => bigPasteBusy(view) || picturesBusy(view);
  if (onUpdate) hearChanges(view, (doc) => arriving() || onUpdate(ctx, doc));
  let stopWriting: (() => void) | null = null;
  const pasting = {
    began() {
      if (stopWriting) return;
      onArriving?.(true);
      stopWriting = writeMeanwhile(view, () => onUpdate?.(ctx, view.state.doc));
    },
    settled() {
      if (arriving() || view.isDestroyed) return;
      linkPictures(view);
      onUpdate?.(ctx, view.state.doc);
      if (stopWriting) onArriving?.(false);
      stopWriting?.();
      stopWriting = null;
    },
  };
  onBigPaste(view, pasting);
  onPictures(view, pasting);
  // The block menu's "Copy link to this location" asks the page, which knows what it is.
  setLocationCopier(view, links?.copyLocation);
  setBlockLinkCopier(view, links?.copyBlock);
  // So does "Ask AI": it opens the page's AI panel with the block as context.
  setBlockAsker(view, links?.askAbout);
  setTableLinks(view, links);
  // And "Page" under Turn into and "Move to page…", which write two pages.
  setBlockMover(view, ctx, links?.moveBlocks);
}

/**
 * Takes the page an editor holds out of it. Its view is destroyed, so whatever still runs for that page (an upload, an answer on its way)
 * finds it gone, and cannot reach the page that comes next.
 */
export function closeIn(crepe: CrepeBuilder): void {
  viewOf(crepe).destroy();
  setPage(crepe.editor.ctx, {});
}

/**
 * Gives an editor another page: an empty view of its own, over the same schema, plugins, parser and serializer, which are what takes long
 * to make. A new view starts every plugin's state and view afresh, so nothing of the last page is left in it by design: selection,
 * decorations, undo, folds, sections, agent marks, painted comments, find, the AI panel's place, pasted links, uploads, large pastes,
 * the slash, mention, block and link menus, the block handle, citations and every node's own view (columns, embeds, tables, code).
 * What is kept beside them is kept by view (a WeakMap) or set here for each page: its links, files, agent actions, template picker,
 * the key its folds are kept by, its sections layout, and who hears of its changes.
 */
export function openIn(crepe: CrepeBuilder, options: KastenCrepeOptions = {}): EditorView {
  const { ctx } = crepe.editor;
  const made = madeAs.get(crepe);
  if (!made) throw new Error("This editor was not made here");
  viewOf(crepe).destroy();
  setPage(ctx, options);
  const view = new EditorView(made.root, { ...made.props, state: stateFor(ctx, made.props.state) });
  view.dom.classList.add("editor");
  ctx.set(editorViewCtx, view);
  followPage(crepe, view, options);
  return view;
}

/** Creates and mounts the editor under `root`. With `shared`, its pages are of the schema all such editors share, so what one has read
 * another can show. */
export async function createKastenCrepe(root: HTMLElement, options: KastenCrepeOptions = {}, shared = false): Promise<CrepeBuilder> {
  const { readOnly = false } = options;
  const page = () => {
    try {
      return viewOf(crepe);
    } catch {
      return null;
    }
  };
  // Only the parts of Crepe a page uses, each by itself: Crepe as a whole brings its own code editor and KaTeX. Kasten has its own chat,
  // slash menu, block handle, placeholders, list rows, tables, bar over picked words, math (which keeps `$5 and $10` plain text) and blocks of code.
  const crepe: CrepeBuilder = new CrepeBuilder({ root, defaultValue: "" })
    // The native caret, as in Notion. The virtual one measures the page on
    // every keystroke, which shows on long notes.
    .addFeature(cursor, { virtual: false })
    // Crepe's default keeps uploads as blob: URLs, which would be saved
    // into the note. Kasten keeps them in assets/ and links them relatively.
    .addFeature(crepeImageBlock, {
      onUpload: (file) => filesOf(crepe.editor.ctx)?.save(file) ?? noUploads(),
      proxyDomURL: (src) => filesOf(crepe.editor.ctx)?.url(src) ?? src,
      blockCaptionPlaceholderText: "Write a caption…",
      blockUploadPlaceholderText: "or paste an image link…",
      inlineUploadPlaceholderText: "or paste an image link…",
    });
  // Both this and the bar over picked words only offer to change the words they stand at.
  if (!readOnly) crepe.addFeature(linkTooltip);
  // A heading's id is set when it is drawn. Nothing reads ids kept in step with every letter typed, and
  // keeping them so takes a second pass over the whole page each time.
  void crepe.editor.remove(syncHeadingIdPlugin);
  // The kit numbers the lists of the whole page after every key; ours looks at the lists that changed.
  void crepe.editor.remove(syncListOrderPlugin);
  // Columns keep their alignment in tables/keep-align.ts.
  void crepe.editor.remove(keepTableAlignPlugin);
  // Copy and paste are Kasten's own, in clipboard/ and paste-files.ts.
  void crepe.editor.remove([milkdownClipboard, uploadPlugin]);
  // What tells the page of a change is page-changes.ts: the kit's own writes the whole page out as each page opens.
  void crepe.editor.remove(listener);
  if (shared) crepe.editor.config(shareSchema);
  crepe.editor
    .config(configureTextEscaping)
    .config(configureMarkdownStyle)
    .config(configureCellBreaks)
    .config(configureInputRules)
    .config(configureUndoSteps)
    .config(configurePageHistory)
    // Tab types no spaces: what it does is in menus/structure-keys.ts.
    .config((ctx) => ctx.update(indentConfig.key, (prev) => ({ ...prev, size: 0 })))
    .config((ctx) => ctx.update(editorViewOptionsCtx, (prev) => ({ ...prev, attributes: () => spoken(!readOnly && page()?.editable !== false), scrollThreshold: ROOM, scrollMargin: ROOM })))
    .config((ctx) => setPage(ctx, options))
    .use(shallowBlocks)
    .use(linkProviderCtx)
    .use(fileProviderCtx)
    .use(templatePickerCtx)
    .use(foldKeyCtx)
    .use(smartCtx)
    .use(smartPageCtx)
    .use([agentActionsCtx, agentMarks, freshWords].flat())
    .use(annotationPaint)
    .use(changeDrawing)
    .use(pageChanges)
    .use(commentMarks)
    .use(findPlugin)
    .use(citePlugin)
    .use(aloudPlugin)
    .use([aiPlugin, trackedPlugin])
    .use([imageBlock, webPictures, animationBlock].flat())
    .use(pictureFields)
    .use([pasteFiles, dropPages])
    .use(pastePictures)
    .use(pasteBig)
    .use(pasteLink)
    .use([keepFocus, linkSpace, besideEmbeds, typeAfterPicked])
    .use(clipboardPlugin)
    .use(carryBlocks)
    .use(fileLinks)
    .use([remarkWikiLink, wikiLinkSchema, wikiLinkView, aloneLinks, atDatesPlugin].flat())
    .use(openLinkKeys)
    // Its keys come before the Notion keymap's: a name is not seen, so no key stops at it.
    .use([remarkBlockName, blockNameSchema, blockNameLineSchema, keepBlockNames].flat())
    .use([remarkCellBreaks, remarkHighlight, highlightSchema].flat())
    .use([linkEndsAtItsEnd, linkInputRule, addresses, typedAddress].flat())
    .use([emptyLine, remarkEmptyTodo, listItemSpacing, listItemView, listOrder, repeatTodo].flat())
    .use(codeView)
    .use([dividerView, sectionsPlugin, smartDecorations].flat())
    .use([remarkCallout, calloutTitleSchema, calloutSchema, calloutView, wrapInCalloutCommand].flat())
    .use([remarkToggle, toggleTitleSchema, toggleTitleView, toggleSchema, toggleView, wrapInToggleCommand].flat())
    .use(columns)
    .use(pagesViews)
    .use(tables)
    .use([remarkColor, textColorSchema, bgColorSchema].flat())
    .use([remarkUnderline, underlineSchema].flat())
    .use([remarkMathSyntax, remarkKastenMath, mathInlineSchema, mathBlockSchema, mathInlineView, mathBlockView, mathEditing, mathKeymap].flat())
    .use([remarkWidget, widgetSchema, widgetView, widgetKeys, askBlockPlace].flat())
    // The slash menu and the bar over picked words see keys before the Notion keymap, so Esc closes them first; so do the picked links.
    .use(pickLinks)
    .use([blockHandle, blockRangePlugin, gutter, codeLanguagePicker, slashMenu, mentionMenu, embedSpots, readOnly ? [] : selectionToolbar, talk, notionKeymap, placeholder, menusCloseWithEditor].flat())
    .use(tabKeys)
    .use([todoInputRule, dividerInputRule, numberedInputRule, headingInputRule, codeInputRule, ...markRules, toggleInputRule, calloutInputRule, quoteInputRule, wikiLinkInputRule, atDateInputRule, mathBlockInputRule, mathInlineInputRule, ...arrowRules]);
  if (readOnly) crepe.setReadonly(true);
  await crepe.create();
  const view = viewOf(crepe);
  madeAs.set(crepe, { root, props: view.props });
  followPage(crepe, view, options);
  return crepe;
}
