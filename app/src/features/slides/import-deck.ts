// Making a deck from a PowerPoint file: the WebAssembly build of the Slides core reads it, the vault keeps
// its pictures (remembering they came from this file), and the deck is made from the text it gives.

import { type ImportedPptx, type ImportReport, importPptx, loadSlides, renamePictures } from "@kasten-slides/wasm";

import type { VaultClient } from "../../lib/vault/types";

/** A deck made from a file. */
export interface ImportedDeck {
  /** Where the deck is in the vault. */
  path: string;
  title: string;
  slides: number;
  pictures: number;
  /** Objects kept as they were, because a deck cannot hold them (a chart, a diagram). */
  kept: number;
  /** Things the import could not do exactly and told about. */
  notes: number;
  /** Those things in words, each said once however many slides have it, without the objects counted in `kept`. */
  changed?: string[];
}

/** How many things that came over differently are told in words. */
const MOST_TOLD = 3;

/** The file's name without its ending, to call a deck the file gives no title of its own. */
export function titleFor(file: Pick<File, "name">): string {
  return file.name.replace(/\.(?:pptx?|pdf|md|markdown)$/i, "").replace(/_+/g, " ").trim() || "Imported presentation";
}

const nameOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

/** Reads a `.pptx`, called `asked` or else what the file calls itself, else the file's name. Nothing is kept yet. Throws in words for a person when it cannot be read. */
export async function readPptx(file: File, asked?: string): Promise<ImportedPptx> {
  await loadSlides();
  const wanted = asked?.trim();
  return importPptx(new Uint8Array(await file.arrayBuffer()), { ...(wanted ? { title: wanted } : {}), name: titleFor(file) });
}

/** Makes the deck of a file that was read, in `project` (the library when null), and answers its path. */
export async function keepPptx(client: VaultClient, { title, deck, media }: ImportedPptx, project: string | null): Promise<string> {
  // The pictures go into the vault first, so the deck never names one that is not there.
  const kept = new Map<string, string>();
  for (const picture of media) {
    const added = await client.addAsset(nameOf(picture.path), picture.bytes, { source: "pptx-import", deck: title });
    kept.set(picture.path, added.path);
  }
  return client.createDeck(title, project, renamePictures(deck, kept));
}

/** Reads `file` and makes a deck of it in `project` (the library when null). Throws in words for a person when the file cannot be read. */
export async function importDeck(client: VaultClient, file: File, project: string | null, asked?: string): Promise<ImportedDeck> {
  const read = await readPptx(file, asked);
  const path = await keepPptx(client, read, project);
  const { report } = read;
  return { path, title: read.title, slides: report.slides, pictures: report.pictures, kept: report.raw.length, notes: report.warnings.length, changed: changedIn(report) };
}

function changedIn(report: ImportReport): string[] {
  const kept = new Set(report.raw.map((object) => object.element));
  return [...new Set(report.warnings.filter(({ element }) => element === null || !kept.has(element)).map(({ message }) => message))];
}

/** "The slide's comments were not imported; an equation in the text was left out, and 2 more." */
function told(changed: readonly string[]): string {
  if (changed.length === 0) return "";
  const words = changed.slice(0, MOST_TOLD).join("; ");
  const more = changed.length - MOST_TOLD;
  return ` ${words.charAt(0).toUpperCase()}${words.slice(1)}${more > 0 ? `, and ${more} more` : ""}.`;
}

/** What to tell the person once the deck is made. */
export function summary(done: ImportedDeck): string {
  const slides = `${done.slides} ${done.slides === 1 ? "slide" : "slides"}`;
  const kept = done.kept > 0 ? ` ${done.kept} ${done.kept === 1 ? "thing was" : "things were"} kept as ${done.kept === 1 ? "a picture" : "pictures"} and cannot be edited here.` : "";
  return `Imported “${done.title}”: ${slides}.${kept}${told(done.changed ?? [])}`;
}
