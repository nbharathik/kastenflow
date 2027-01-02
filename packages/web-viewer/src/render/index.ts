// The page renderer: Markdown text in, a safe tree out, and the tree as an
// HTML string for pages that are published as files. It fetches nothing and
// keeps nothing; what a link or a picture means is asked of the `Resolver`.

export { siteOf, vaultPath, webAddress } from "./address";
export { escapeHtml, pageToHtml, type HtmlOptions } from "./html";
export { plainText } from "./inline";
export { pageLanguage } from "./language";
export { NOWHERE, plainPage, readPage } from "./page";
export { leadsTo, type Block, type Callout, type Color, type FileKind, type Footnote, type Inline, type Item, type Page, type Picture, type Resolver, type Target } from "./tree";
export { wikiParts } from "./wikilink";
