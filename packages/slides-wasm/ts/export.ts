// Exporting a deck: the file, and the pictures it needs.

import type { Deck } from "./generated/index.ts";

/** What to put in a PowerPoint file. */
export interface ExportOptions {
  /** Write the speaker notes (default true). */
  notes?: boolean;
  /** Keep hidden and backup slides, still hidden in the file (default false: whoever has the file can show them). A warning says how many stay out or go in. */
  includeHidden?: boolean;
  /**
   * What a slide with steps becomes: `expand` (the default) is a slide for each state, in order,
   * titled "Title (2/5)"; `final` is one slide, as it stands after the last click; `animate` is one
   * slide with the clicks as PowerPoint animations, and a slide for each state where a step is one
   * PowerPoint has no animation for. Slides keep the numbers they have in a talk either way.
   */
  steps?: "expand" | "final" | "animate";
  /** Write this slide alone, by id, even when it is hidden. */
  only?: string;
  /** Cut the cropped part of a picture out of its pixels (default true). When false it is only hidden in the file, and whoever has the file can bring it back. */
  cutCropped?: boolean;
  /** The day it is, as `2026-03-05`: what today's date on the slides says until a program that opens the file brings it up to date. Without it, it says its format. */
  today?: string;
}

/** Something an export could not do exactly, and so did another way. */
export interface ExportWarning {
  slide: string | null;
  element: string | null;
  message: string;
}

export interface PptxExport {
  /** The `.pptx` file. */
  bytes: Uint8Array;
  warnings: ExportWarning[];
}

/** The keys of a deck whose value is the path of a picture in the host's store. */
const PICTURE_KEYS = new Set(["src", "image", "preview"]);

/**
 * The picture paths a deck names, in the order they first appear: the `src`
 * of image elements, background images, and stand-in images of other elements.
 * Anything else that has such a key and a string in it is asked for too; the
 * host says which it has, and the rest is left out of the file. Not asked for:
 * the slides put aside in the archive (no export or show has them), and the
 * files of videos and audio (not pictures; a show that plays them asks for
 * them itself).
 */
export function picturePaths(deck: Deck): string[] {
  const found = new Set<string>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
    } else if (value !== null && typeof value === "object") {
      const media = "type" in value && (value.type === "video" || value.type === "audio");
      for (const [key, inner] of Object.entries(value)) {
        if (media && key === "src") continue;
        if (PICTURE_KEYS.has(key) && typeof inner === "string" && inner !== "") found.add(inner);
        else walk(inner);
      }
    }
  };
  const { archive: _put_aside, ...shown } = deck;
  walk(shown);
  return [...found];
}

/** The pictures as the WebAssembly call takes them: names, their bytes one after another, and each length. */
export function packPictures(pictures: ReadonlyMap<string, Uint8Array>): { names: string; bytes: Uint8Array; lengths: Uint32Array } {
  const names = [...pictures.keys()];
  const bytes = new Uint8Array(names.reduce((sum, name) => sum + (pictures.get(name)?.length ?? 0), 0));
  const lengths = new Uint32Array(names.length);
  let at = 0;
  names.forEach((name, i) => {
    const picture = pictures.get(name) ?? new Uint8Array();
    bytes.set(picture, at);
    lengths[i] = picture.length;
    at += picture.length;
  });
  return { names: JSON.stringify(names), bytes, lengths };
}
