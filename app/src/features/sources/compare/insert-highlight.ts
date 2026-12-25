// "Insert in page": a highlight of a PDF or of a page kept from the web goes
// into a page, beside it or anywhere, as a quotation with its source (page and
// citation, or address) and a link back to the highlight. The page is changed by the vault's append, after the page
// open on it has written what was typed and before it reloads, as the
// to-do lists of a dashboard do.

import { textHighlightLink } from "../../../lib/kasten-links";
import { frontUrl } from "../../../lib/url-key";
import type { TextHighlight } from "../../../lib/vault/annotation-types";
import type { Highlight } from "../../../lib/vault/source-types";
import type { NoteMeta } from "../../../lib/vault/types";
import { openPaths } from "../../chat/open-pages";
import { usePeek } from "../../peek/store";
import { chipLabel } from "../../references/labels";
import { buildRows } from "../../references/rows";
import { flushPath, takeIn } from "../../workspace/page/open-page";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { sourceTitle, useSources } from "../store";
import { escapeMarkdown, quoteBlock, type PaperRef } from "./pages";
import { withoutPageEnding } from "../../../lib/vault/note-name";

/** What is put in a page: a highlight and where it is from. */
export type Quote = { kind: "pdf"; source: string; highlight: Highlight } | { kind: "page"; note: string; highlight: TextHighlight };

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The paper a PDF in `sources/` is: its reference when one goes with it, else the PDF by its title. */
export async function paperOf(source: string): Promise<PaperRef> {
  const { client } = useWorkspace.getState();
  const title = sourceTitle(useSources.getState().list, source);
  try {
    const row = client ? buildRows(await client.bibliography(), [source]).find((r) => r.pdf === source) : undefined;
    if (row) return { key: row.key, label: chipLabel(row.entry), title: row.title || row.key, source };
  } catch {
    // Without a bibliography the PDF is named by its title.
  }
  return { key: null, label: title, title, source };
}

/** A quotation ready to be written: its Markdown, and what a page of notes about its source is called. */
export interface Quotation {
  markdown: string;
  about: string;
}

/** The words of a page kept from the web, with its title leading back to them and the address it came from. */
export function webQuote(page: { id: string | null; title: string; url: string | null }, h: TextHighlight): string {
  const title = escapeMarkdown(page.title);
  const back = page.id ? `[${title}](${textHighlightLink(page.id, h.id)})` : title;
  const web = page.url && /^https?:\/\/[^\s<>]+$/i.test(page.url) ? ` · <${page.url}>` : "";
  const comment = (h.comment ?? "").replace(/\s+/g, " ").trim();
  return `> ${escapeMarkdown(h.anchor.quote)}\n>\n> ${back}${web}\n${comment ? `\nComment: ${escapeMarkdown(comment)}\n` : ""}`;
}

/** The address a page was kept from: its `url` property, or the `url` key of its frontmatter. */
async function addressOf(path: string, note: NoteMeta | undefined): Promise<string | null> {
  const prop = note?.props.url;
  if (typeof prop === "string" && prop.trim()) return prop.trim();
  // A page that cannot be read is quoted without its address.
  const file = await useWorkspace.getState().client?.read(path).catch(() => null);
  return file ? frontUrl(file.text) : null;
}

export async function quotationOf(quote: Quote): Promise<Quotation> {
  if (quote.kind === "pdf") {
    const paper = await paperOf(quote.source);
    return { markdown: quoteBlock(paper, quote.highlight), about: paper.label || paper.title };
  }
  const note = noteAt(useWorkspace.getState().notes, quote.note);
  const title = note ? titleOf(note) : withoutPageEnding(quote.note.split("/").pop()!);
  return { markdown: webQuote({ id: note?.id ?? null, title, url: await addressOf(quote.note, note) }, quote.highlight), about: title };
}

/** The pages open in the window, the one in front first. These are where a quotation can go; a page is not quoted in itself. */
export function openPages(quote?: Quote): NoteMeta[] {
  const state = useWorkspace.getState();
  const peek = usePeek.getState().peek?.path ?? null;
  const own = quote?.kind === "page" ? quote.note : null;
  return openPaths(state, peek).flatMap((path) => (path === own ? [] : (noteAt(state.notes, path) ?? [])));
}

/** Adds the quotation to the end of the page at `path`. False when it was refused (the reason is said). */
export async function addQuotation(path: string, { markdown }: Quotation): Promise<boolean> {
  const { client, toast } = useWorkspace.getState();
  if (!client) return false;
  try {
    // What is typed in the page is written first, so the change is made on the page as it is.
    await flushPath(path);
    const saved = await client.append(path, markdown);
    useWorkspace.getState().noteChanged(saved.meta);
    takeIn(saved);
    toast(`Added the quotation to “${saved.meta.title}”`, { label: "Open", run: () => useWorkspace.getState().openPath(path, "here") });
    return true;
  } catch (err) {
    toast(message(err), "failed");
    return false;
  }
}

/** Makes a page for notes on the source, beside it, and puts the quotation in it. */
export async function quoteInNewPage({ markdown, about }: Quotation): Promise<boolean> {
  const { create, toast, openRight } = useWorkspace.getState();
  const made = await create({ kind: "page", title: `Notes on ${about}`, body: markdown }, false);
  if (!made) return false;
  openRight({ view: "page", path: made.meta.path });
  toast(`Made “${made.meta.title}” beside it, with the quotation in it`);
  return true;
}
