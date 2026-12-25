// Files a deck can be made of, read before anything is made: what each would become, to be looked at first. A PowerPoint file goes through the
// importer that "Import PowerPoint…" uses; a PDF and a Markdown file have readers of their own.

import type { Deck } from "@kasten-slides/wasm";

import type { VaultClient } from "../../lib/vault/types";
import { keepPptx, readPptx } from "./import-deck";

/** What a file would become. */
export interface ReadDeck {
  title: string;
  /** How many slides the deck will have. */
  slides: number;
  /** The deck to draw, with at least the first `FIRST` of its slides. */
  deck: Deck;
  /** Where the window finds a picture that is still only in the file. */
  pictures: ReadonlyMap<string, string>;
  /** What of the file the deck will not have, or not as it was, a sentence each. */
  lost: string[];
  /** Makes the deck in `project` (the library when null) and answers its path. `step` hears how far it is, from 0 to 1, and throws to stop. */
  keep(client: VaultClient, project: string | null, step?: (part: number) => void): Promise<string>;
  /** Lets go of what was read. */
  dispose(): void;
}

/** The first slides shown of each file. */
export const FIRST = 3;
/** Sentences said about one file; the rest are counted. */
const MOST_SAID = 4;

type Kind = "pptx" | "pdf" | "markdown";

/** What kind of file this is, by its name; null when no deck can be made of it. */
export function kindOf(name: string): Kind | null {
  if (/\.pptx$/i.test(name)) return "pptx";
  if (/\.pdf$/i.test(name)) return "pdf";
  return /\.(?:md|markdown)$/i.test(name) ? "markdown" : null;
}

const TYPES = /^(?:application\/pdf|text\/(?:markdown|x-markdown|plain)|application\/vnd\.openxmlformats-officedocument\.presentationml\.presentation|)$/;

/** Whether a drag may hold such a file. Its names are hidden while it moves, and some systems give Markdown no type. */
export const mayHoldDecks = (data: DataTransfer): boolean => {
  if (!data.types.includes("Files")) return false;
  const files = [...(data.items ?? [])].filter((item) => item.kind === "file");
  return files.length === 0 || files.some((item) => TYPES.test(item.type));
};

/** What a reader reports, as a sentence of its own. */
const sentence = (said: string): string => `${said.charAt(0).toUpperCase()}${said.slice(1)}${/[.!?]$/.test(said) ? "" : "."}`;

/** The first few sentences, each once, and how many more there are. */
export function shorten(said: readonly string[]): string[] {
  const all = [...new Set(said)];
  const more = all.length - MOST_SAID;
  return more > 0 ? [...all.slice(0, MOST_SAID), `And ${more} more.`] : all;
}

async function pptx(file: File): Promise<ReadDeck> {
  const read = await readPptx(file);
  const { raw, warnings, hidden, slides } = read.report;
  const urls = new Map(read.media.map(({ path, bytes }) => [path, URL.createObjectURL(new Blob([bytes as BlobPart], path.endsWith(".svg") ? { type: "image/svg+xml" } : {}))]));
  return {
    title: read.title,
    slides,
    deck: JSON.parse(read.deck) as Deck,
    pictures: urls,
    lost: shorten([
      ...(raw.length > 0 ? [raw.length === 1 ? "One thing is kept as a picture and cannot be edited here." : `${raw.length} things are kept as pictures and cannot be edited here.`] : []),
      ...(hidden > 0 ? [hidden === 1 ? "One slide is hidden in the file." : `${hidden} slides are hidden in the file.`] : []),
      ...warnings.map(({ message }) => sentence(message)),
    ]),
    keep: (client, project) => keepPptx(client, read, project),
    dispose: () => urls.forEach((url) => URL.revokeObjectURL(url)),
  };
}

/** Reads one file. Throws in words for a person when no deck can be made of it. */
export async function readFile(client: VaultClient, file: File, project: string | null): Promise<ReadDeck> {
  switch (kindOf(file.name)) {
    case "pptx":
      return pptx(file);
    case "pdf":
      return (await import("./read-pdf")).readPdf(file);
    case "markdown":
      return (await import("./read-markdown")).readMarkdown(client, file, project);
    default:
      throw new Error("Only PowerPoint (.pptx), PDF and Markdown files become decks.");
  }
}
