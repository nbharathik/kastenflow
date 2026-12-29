// Pages as a Word file: text that can be worked on, with Word's own headings, lists, footnotes, formulas and comments. Several pages
// become one file, each on a new page of paper, with a table of contents in front.

import type { Block, Inline } from "@kastenflow/web-viewer/render";

import { fileStem } from "../names";
import type { ExportDoc, Writer } from "../types";
import { blockOf, contentsOf, factsTable, named, paragraph, type Office, type Place } from "./blocks";
import { Comments } from "./comments";
import { Footnotes } from "./footnotes";
import { formulas, type Formulas } from "./formulas";
import { wordLanguage } from "./language";
import { Media } from "./media";
import { Numbering } from "./numbering";
import { appFacts, contentTypes, coreFacts, footer, Links, packageLinks, section, settings, sheetOf } from "./parts";
import { headingName, headingsOf, pageName, Places } from "./places";
import { run, runsOf } from "./runs";
import { styles, TITLE_SIZE } from "./styles";
import { el, textPart } from "./xml";
import { packed, type Part } from "./zip";

export const WORD_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Word's outline is used down to here. */
const LAST_HEADING = 6;
/** How long the window waits for the writer before it gets a turn, in milliseconds. */
const STRETCH = 12;

/** Lets the window draw and answer. A timer would crawl while the window is behind another. */
const turn = (): Promise<void> =>
  new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });

const titleWords = (doc: ExportDoc): Inline[] => [{ type: "text", text: doc.icon ? `${doc.icon} ${doc.title}` : doc.title }];

export const write: Writer = async (set, choices, job) => {
  const several = set.docs.length > 1;
  const lang = set.lang ?? set.docs[0]?.lang ?? null;
  const sheet = sheetOf(choices.paper);
  const width = sheet.width - 2 * sheet.margin;
  const links = new Links();
  const media = new Media();
  const comments = new Comments();
  const footnotes = new Footnotes();
  const numbering = new Numbering();
  const places = new Places(set.docs);
  let last = 0;
  const id = () => ++last;

  await media.take(set.assets, job);
  const math: Formulas = set.docs.some((doc) => doc.page.math) ? await formulas() : () => null;

  const body: string[] = [];
  const top = Math.min(...set.docs.map((doc) => doc.depth));
  /** The level a page's name has in the outline of a file of several. */
  const levelOf = (doc: ExportDoc) => Math.min(doc.depth - top + 1, LAST_HEADING);
  const under = (doc: ExportDoc, level: number) => Math.min((several ? levelOf(doc) : 0) + level, LAST_HEADING);

  if (several) {
    const deepest = Math.max(3, ...set.docs.map(levelOf));
    const entries = set.docs.flatMap((doc, page) => [
      { level: levelOf(doc), text: titleWords(doc).map((w) => (w.type === "text" ? w.text : "")).join(""), name: pageName(page) },
      ...headingsOf(doc.page.blocks).map((heading) => ({ level: under(doc, heading.level), text: heading.text, name: headingName(page, heading.id) })),
    ]);
    body.push(paragraph({ style: "Title", words: set.title }, run(set.title)), contentsOf(entries.filter((entry) => entry.level <= deepest && entry.text.trim() !== ""), deepest, { id }));
  }

  let since = performance.now();
  for (const [page, doc] of set.docs.entries()) {
    job.progress?.({ doing: "Writing the Word file", done: page, total: set.docs.length });
    const title = titleWords(doc);
    const office: Office = {
      links,
      media,
      marks: choices.comments ? comments.place(doc.comments, doc.page.blocks, title) : new Map(),
      lang: doc.lang && doc.lang !== lang ? wordLanguage(doc.lang) : null,
      bookmark: (target) => places.of(target, page),
      math,
      note: (n) => notes.mark(n),
      numbering,
      id,
      headingStyle: (level) => `Heading${under(doc, level)}`,
      headingName: (heading) => headingName(page, heading),
      // A picture as high as the paper would push its caption to the next page.
      height: sheet.height - 2 * sheet.margin - 900,
    };
    const notes = footnotes.page(doc.page.footnotes, () => office, width);
    const place: Place = { left: 0, width, depth: 0, look: {} };
    const name = runsOf(title, several ? { size: TITLE_SIZE - 4 } : {}, office, { width, height: office.height });
    body.push(paragraph({ style: several ? `Heading${levelOf(doc)}` : "Title", fresh: several, words: doc.title }, named(pageName(page), name, office)));
    if (choices.facts && doc.facts.length > 0) body.push(factsTable(doc.facts, width, office));
    const each = async (blocks: readonly Block[]) => {
      for (const block of blocks) {
        body.push(blockOf(block, place, office));
        if (performance.now() - since < STRETCH) continue;
        await turn();
        job.signal?.throwIfAborted();
        since = performance.now();
      }
    };
    await each(doc.page.blocks);
    // A note nothing on the page points at stands at its end, so that its words are not lost.
    for (const note of notes.rest()) await each(note.children);
  }

  job.signal?.throwIfAborted();
  const encoder = new TextEncoder();
  const text = (name: string, xml: string): Part => ({ name, bytes: encoder.encode(xml) });
  for (const kind of ["styles", "numbering", "settings", "footnotes"]) links.add(kind, `${kind}.xml`);
  if (!comments.empty) links.add("comments", "comments.xml");
  const document = textPart("w:document", el("w:body", null, body.join("") + section(sheet, links.add("footer", "footer1.xml"))));
  const parts: Part[] = [
    text("_rels/.rels", packageLinks()),
    text("word/document.xml", document),
    text("word/_rels/document.xml.rels", links.xml()),
    text("word/styles.xml", styles(lang, width)),
    text("word/numbering.xml", numbering.xml()),
    text("word/settings.xml", settings(lang)),
    text("word/footnotes.xml", footnotes.xml()),
    ...(footnotes.links.empty ? [] : [text("word/_rels/footnotes.xml.rels", footnotes.links.xml())]),
    ...(comments.empty ? [] : [text("word/comments.xml", comments.xml())]),
    text("word/footer1.xml", footer()),
    text("docProps/core.xml", coreFacts(set.title, lang, new Date())),
    text("docProps/app.xml", appFacts()),
    ...media.parts,
  ];
  const names = parts.map((part) => part.name);
  const bytes = await packed([text("[Content_Types].xml", contentTypes(names)), ...parts]);
  job.signal?.throwIfAborted();
  job.progress?.({ doing: "Writing the Word file", done: set.docs.length, total: set.docs.length });
  const name = `${fileStem(set.title)}.docx`;
  return { name, files: [{ name, bytes, type: WORD_TYPE }] };
};
