// Kasten's page editor: Milkdown Crepe with Kasten's wiki-links, the
// escaping fix, and Notion's blocks and menus.

import type { Extension } from "@codemirror/state";
import { Crepe } from "@milkdown/crepe";
import { editorViewCtx, editorViewOptionsCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { clipboard as milkdownClipboard } from "@milkdown/kit/plugin/clipboard";
import { indentConfig } from "@milkdown/kit/plugin/indent";
import { uploadPlugin } from "@milkdown/kit/plugin/upload";
import { syncHeadingIdPlugin } from "@milkdown/kit/preset/commonmark";
import type { Node } from "@milkdown/kit/prose/model";
import type { EditorView } from "@milkdown/kit/prose/view";

import { annotationPaint } from "../../annotations/paint";
import { commentMarks } from "../comments/comment-marks";
import { agentActionsCtx, agentMarks, type AgentActions } from "./blocks/agent-marks";
import { aiPlugin } from "./ai/ai";
import { findPlugin } from "./find/find";
import { citePlugin } from "./cite/decorate";
import { calloutSchema, calloutTitleSchema, remarkCallout, wrapInCalloutCommand } from "./blocks/callout";
import { calloutView } from "./blocks/callout-view";
import { imageBlock } from "./blocks/image-block";
import { mathBlockInputRule, mathBlockSchema, mathInlineInputRule, mathInlineSchema, mathKeymap } from "./blocks/math";
import { remarkKastenMath, remarkMathSyntax } from "./blocks/math-remark";
import { mathBlockView, mathEditing, mathInlineView } from "./blocks/math-view";
import { bgColorSchema, remarkColor, textColorSchema } from "./blocks/color";
import { remarkToggle, toggleSchema, toggleTitleSchema, toggleTitleView, wrapInToggleCommand } from "./blocks/toggle";
import { columns } from "./columns";
import { setTableLinks, tables } from "./tables";
import { toggleView } from "./blocks/toggle-view";
import { remarkUnderline, underlineSchema } from "./blocks/underline";
import { aloneLinks } from "./blocks/alone";
import { dividerView } from "./blocks/divider-view";
import { codeKeys } from "./blocks/code-keys";
import { blockNameLineSchema, blockNameSchema, remarkBlockName } from "./blocks/block-name";
import { keepBlockNames } from "./blocks/block-name-keep";
import { typeAfterPicked } from "./blocks/inline-picked";
import { configureCellBreaks, remarkCellBreaks } from "./blocks/cell-breaks";
import { highlightSchema, remarkHighlight } from "./blocks/highlight";
import { linkEndsAtItsEnd, linkInputRule } from "./blocks/link";
import { emptyLine, listItemSpacing, remarkEmptyTodo } from "./blocks/list-item";
import { listItemView } from "./blocks/list-item-view";
import { atDateInputRule, atDatesPlugin } from "./blocks/at-dates";
import { wikiLinkView } from "./blocks/wikilink-view";
import { foldKeyCtx, smartCtx, smartPageCtx } from "./sections/key";
import { sectionsPlugin, smartDecorations } from "./sections/sections";
import { clipboardPlugin } from "./clipboard";
import { configureTextEscaping } from "./escaping";
import { fileProviderCtx, type FileProvider } from "./files";
import { keepFocus } from "./keep-focus";
import { linkProviderCtx, type LinkProvider } from "./links";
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
import { setBlockMover } from "./move-out/mover";
import { mentionMenu } from "./menus/mention";
import { placeholder } from "./menus/placeholder";
import { fileLinks } from "./file-links";
import { repeatTodo } from "./repeat-todo";
import { bigPasteBusy, onBigPasteSettled, pasteBig } from "./paste-big";
import { pasteFiles } from "./paste-files";
import { pasteLink } from "./paste-link";
import { configurePageHistory } from "./page-history";
import { linkPictures, onPicturesKept, pastePictures, picturesBusy } from "./paste-pictures";
import { templatePickerCtx } from "./template-pick";
import { addresses } from "./menus/addresses";
import { arrowRules, calloutInputRule, codeInputRule, configureInputRules, dividerInputRule, headingInputRule, markRules, numberedInputRule, quoteInputRule, todoInputRule, toggleInputRule, wikiLinkInputRule } from "./menus/shortcuts";
import { tabKeys } from "./menus/structure-keys";
import { slashMenu } from "./menus/slash";
import { buildToolbar } from "./menus/toolbar";
import { menusCloseWithEditor } from "./ui/close-with-editor";
import { configureUndoSteps } from "./undo-steps";
import { webPictures } from "./web-pictures";
import { remarkWikiLink, wikiLinkSchema } from "./wikilink";

export interface KastenCrepeOptions {
  /** Called when the document has changed, debounced by Milkdown (200 ms).
   * Loading a note counts as a change. */
  onUpdate?: (ctx: Ctx, doc: Node) => void;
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
}

/** The token-built code theme and colours, loaded on demand; without them Crepe keeps its own. */
async function codeTheme(): Promise<Extension | null> {
  try {
    const [{ codemirrorTheme }, { codeColours }] = await Promise.all([import("../../../ui/codemirror-theme"), import("./blocks/code-colours")]);
    return [codemirrorTheme(), codeColours];
  } catch {
    return null;
  }
}

const noUploads = () => Promise.reject(new Error("This editor keeps no files; paste a link instead."));

/** What a screen reader says of the text. Tab does not leave it, so the way out is said; one only read is plain content. */
const spoken = (editable: boolean): Record<string, string> =>
  editable ? { role: "textbox", "aria-multiline": "true", "aria-label": "Text", "aria-description": "Escape, then Tab, leaves the text" } : {};

/** Creates and mounts the editor under `root`. */
export async function createKastenCrepe(root: HTMLElement, options: KastenCrepeOptions = {}): Promise<Crepe> {
  const { files } = options;
  const theme = await codeTheme();
  let page: EditorView | null = null;
  const crepe = new Crepe({
    root,
    defaultValue: "",
    features: {
      // Kasten's own chat replaces Crepe's AI.
      [Crepe.Feature.AI]: false,
      [Crepe.Feature.TopBar]: false,
      // Kasten's own Notion-style slash menu, block handle and placeholders.
      [Crepe.Feature.BlockEdit]: false,
      [Crepe.Feature.Placeholder]: false,
      // Kasten has its own math, which keeps `$5 and $10` plain text.
      [Crepe.Feature.Latex]: false,
      // Kasten draws its own list rows: Crepe's start a small program each.
      [Crepe.Feature.ListItem]: false,
    },
    featureConfigs: {
      [Crepe.Feature.Toolbar]: { buildToolbar },
      // The native caret, as in Notion. The virtual one measures the page on
      // every keystroke, which shows on long notes.
      [Crepe.Feature.Cursor]: { virtual: false },
      // Code blocks take their colours from the tokens, so they follow the theme.
      [Crepe.Feature.CodeMirror]: { ...(theme ? { theme } : {}), extensions: [codeKeys(() => page)] },
      // Crepe's default keeps uploads as blob: URLs, which would be saved
      // into the note. Kasten keeps them in assets/ and links them relatively.
      [Crepe.Feature.ImageBlock]: {
        onUpload: (file) => (files ? files.save(file) : noUploads()),
        proxyDomURL: (src) => files?.url(src) ?? src,
        blockUploadPlaceholderText: "or paste an image link…",
        inlineUploadPlaceholderText: "or paste an image link…",
      },
    },
  });
  // A heading's id is set when it is drawn. Nothing reads ids kept in step with every letter typed, and
  // keeping them so takes a second pass over the whole page each time.
  void crepe.editor.remove(syncHeadingIdPlugin);
  // Copy and paste are Kasten's own, in clipboard/ and paste-files.ts.
  void crepe.editor.remove([milkdownClipboard, uploadPlugin]);
  crepe.editor
    .config(configureTextEscaping)
    .config(configureMarkdownStyle)
    .config(configureCellBreaks)
    .config(configureInputRules)
    .config(configureUndoSteps)
    .config(configurePageHistory)
    // Tab types no spaces: what it does is in menus/structure-keys.ts.
    .config((ctx) => ctx.update(indentConfig.key, (prev) => ({ ...prev, size: 0 })))
    .config((ctx) => ctx.update(editorViewOptionsCtx, (prev) => ({ ...prev, attributes: () => spoken(page?.editable !== false) })))
    .config((ctx) => {
      if (options.links) ctx.set(linkProviderCtx.key, options.links);
      if (files) ctx.set(fileProviderCtx.key, files);
      if (options.agent) ctx.set(agentActionsCtx.key, options.agent);
      if (options.onTemplate) ctx.set(templatePickerCtx.key, options.onTemplate);
      if (options.foldKey) ctx.set(foldKeyCtx.key, options.foldKey);
      if (options.smart) ctx.set(smartCtx.key, true);
      if (options.onSmartPage) ctx.set(smartPageCtx.key, options.onSmartPage);
    })
    .use(linkProviderCtx)
    .use(fileProviderCtx)
    .use(templatePickerCtx)
    .use(foldKeyCtx)
    .use(smartCtx)
    .use(smartPageCtx)
    .use([agentActionsCtx, agentMarks])
    .use(annotationPaint)
    .use(commentMarks)
    .use(findPlugin)
    .use(citePlugin)
    .use(aiPlugin)
    .use(imageBlock)
    .use(webPictures)
    .use(pasteFiles)
    .use(pastePictures)
    .use(pasteBig)
    .use(pasteLink)
    .use([keepFocus, typeAfterPicked])
    .use(clipboardPlugin)
    .use(fileLinks)
    .use([remarkWikiLink, wikiLinkSchema, wikiLinkView, aloneLinks, atDatesPlugin].flat())
    // Its keys come before the Notion keymap's: a name is not seen, so no key stops at it.
    .use([remarkBlockName, blockNameSchema, blockNameLineSchema, keepBlockNames].flat())
    .use([remarkCellBreaks, remarkHighlight, highlightSchema].flat())
    .use([linkEndsAtItsEnd, linkInputRule, addresses].flat())
    .use([emptyLine, remarkEmptyTodo, listItemSpacing, listItemView, repeatTodo].flat())
    .use([dividerView, sectionsPlugin, smartDecorations].flat())
    .use([remarkCallout, calloutTitleSchema, calloutSchema, calloutView, wrapInCalloutCommand].flat())
    .use([remarkToggle, toggleTitleSchema, toggleTitleView, toggleSchema, toggleView, wrapInToggleCommand].flat())
    .use(columns)
    .use(tables)
    .use([remarkColor, textColorSchema, bgColorSchema].flat())
    .use([remarkUnderline, underlineSchema].flat())
    .use([remarkMathSyntax, remarkKastenMath, mathInlineSchema, mathBlockSchema, mathInlineView, mathBlockView, mathEditing, mathKeymap].flat())
    // The slash menu sees keys before the Notion keymap, so Esc closes it first.
    .use([blockHandle, blockRangePlugin, gutter, codeLanguagePicker, slashMenu, mentionMenu, embedSpots, notionKeymap, placeholder, menusCloseWithEditor].flat())
    .use(tabKeys)
    .use([todoInputRule, dividerInputRule, numberedInputRule, headingInputRule, codeInputRule, ...markRules, toggleInputRule, calloutInputRule, quoteInputRule, wikiLinkInputRule, atDateInputRule, mathBlockInputRule, mathInlineInputRule, ...arrowRules]);
  const { onUpdate } = options;
  // While a large paste goes in a part at a time, or pictures that came with one are being kept, the page is not
  // written after each step: it is written once, when all is in.
  const arriving = (view: EditorView) => bigPasteBusy(view) || picturesBusy(view);
  if (onUpdate) {
    crepe.on((api) =>
      api.updated((ctx, doc) => {
        if (!arriving(ctx.get(editorViewCtx))) onUpdate(ctx, doc);
      }),
    );
  }
  await crepe.create();
  const view = crepe.editor.ctx.get(editorViewCtx);
  page = view;
  const arrived = () => {
    if (arriving(view)) return;
    linkPictures(view);
    onUpdate?.(crepe.editor.ctx, view.state.doc);
  };
  onBigPasteSettled(view, arrived);
  onPicturesKept(view, arrived);
  // The block menu's "Copy link to this location" asks the page, which knows what it is.
  setLocationCopier(view, options.links?.copyLocation);
  setBlockLinkCopier(view, options.links?.copyBlock);
  // So does "Ask AI": it opens the page's AI panel with the block as context.
  setBlockAsker(view, options.links?.askAbout);
  setTableLinks(view, options.links);
  // And "Page" under Turn into and "Move to page…", which write two pages.
  setBlockMover(view, crepe.editor.ctx, options.links?.moveBlocks);
  return crepe;
}
