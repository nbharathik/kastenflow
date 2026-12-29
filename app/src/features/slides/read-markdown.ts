// A Markdown file as a deck: the draft a page gets ("Turn sections into a deck"), made into slides at once. The file is not a page of the
// vault, so its slides remember no page to be kept in step with.

import { DeckEngine, draftStoryboard, loadSlides, pageBody, pageSections } from "@kasten-slides/wasm";
import type { Deck, StoryEntry } from "@kasten-slides/wasm";

import type { VaultClient } from "../../lib/vault/types";
import { deckName } from "../pages/present/storyboard/generate";
import { picturesIn, sizesOf } from "../pages/present/storyboard/pictures";
import { pieceOf } from "../pages/present/storyboard/words";
import { startFromBrand } from "./brand-host";
import { titleFor } from "./import-deck";
import { type ReadDeck, shorten } from "./read-files";

const DIVIDER = /^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
/** A first line longer than this is a sentence and no title. */
const LONGEST_TITLE = 80;

/** The parts of a text without headings, cut at its dividers; the lines of a code block are no dividers. */
function partsOf(body: string): string[] {
  const parts: string[][] = [[]];
  let fence = "";
  for (const line of body.split(/\r?\n/)) {
    const mark = FENCE.exec(line)?.[1] ?? "";
    if (fence ? mark.startsWith(fence) : mark) fence = fence ? "" : mark;
    if (!fence && !mark && DIVIDER.test(line)) parts.push([]);
    else parts.at(-1)!.push(line);
  }
  return parts.map((lines) => lines.join("\n").trim()).filter(Boolean);
}

/** The title and the slides of a Markdown file; `name` is what it is called without a heading at its top. */
export function draftOf(markdown: string, name: string): { title: string; entries: StoryEntry[] } {
  const body = pageBody(markdown);
  const sections = pageSections(body);
  const lines = body.split("\n");
  // One heading of the first level above everything names the talk, and is not a slide besides.
  const tops = sections.filter(({ level }) => level === 1);
  const top = tops.length === 1 && lines.slice(0, tops[0]!.line).every((line) => !line.trim()) ? tops[0]! : null;
  const title = deckName(top?.title || name);
  const page = { page: name, title, markdown: top ? lines.slice(top.line + 1).join("\n") : body };
  if (sections.length > (top ? 1 : 0)) return { title, entries: draftStoryboard(page) };
  const parts = partsOf(page.markdown);
  if (parts.length < 2) return { title, entries: draftStoryboard(page) };
  const chunks = parts.map((part) => {
    const [first = "", ...rest] = part.split("\n");
    const words = pieceOf(first).kind === "words" && first.length <= LONGEST_TITLE && !FENCE.test(first);
    return words ? { title: first.trim(), markdown: rest.join("\n").trim() } : { title, markdown: part };
  });
  return { title, entries: draftStoryboard(page, { chunks }) };
}

/** The entries without the pictures the vault does not have, and the names of those. */
function withoutMissing(entries: readonly StoryEntry[], there: Readonly<Record<string, unknown>>): { entries: StoryEntry[]; missing: string[] } {
  const missing: string[] = [];
  const kept = entries.map((entry) => ({
    ...entry,
    sources: [],
    evidence: entry.evidence.filter((block) => {
      const piece = pieceOf(block);
      if (piece.kind !== "picture" || there[piece.src]) return true;
      missing.push(piece.src);
      return false;
    }),
  }));
  return { entries: kept, missing };
}

export async function readMarkdown(client: VaultClient, file: File, project: string | null): Promise<ReadDeck> {
  const [markdown] = await Promise.all([file.text(), loadSlides()]);
  const drafted = draftOf(markdown, titleFor(file));
  if (drafted.entries.length === 0) throw new Error("There is nothing in the file to make slides of.");
  const { title } = drafted;
  const sizes = await sizesOf(client, picturesIn(drafted.entries));
  const { entries, missing } = withoutMissing(drafted.entries, sizes);
  const engine = DeckEngine.create(title, "Light");
  try {
    const { omitted } = engine.apply("add_storyboard_slides", { entries, sizes }).output;
    await startFromBrand(client, project, engine);
    const text = engine.save();
    const deck: Deck = engine.deck;
    return {
      title,
      slides: deck.slides.length,
      deck,
      pictures: new Map(),
      lost: shorten([...missing.map((src) => `The picture ${src} is not in the file, so its slide goes without it.`), ...omitted.map(({ reason }) => reason)]),
      keep: (vault, where) => vault.createDeck(title, where, text),
      dispose: () => {},
    };
  } finally {
    engine.dispose();
  }
}
