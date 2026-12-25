// The page renderer: Markdown text in, a safe tree out, and the tree as an
// HTML string for pages that are published as files. It fetches nothing and
// keeps nothing; what a link or a picture means is asked of the `Resolver`.

export { siteOf, vaultPath, webAddress } from "./address";
export { escapeHtml, pageToHtml, type HtmlOptions } from "./html";
export { plainText } from "./inline";
export { pageLanguage } from "./language";
export { NOWHERE, plainPage, readPage } from "./page";
export type { Block, Callout, Color, FileKind, Footnote, Inline, Item, Page, Picture, Resolver, Target } from "./tree";
export { wikiParts } from "./wikilink";
