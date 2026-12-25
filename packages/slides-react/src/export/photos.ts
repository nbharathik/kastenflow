// The pictures of a deck as they may leave this computer: without the place, the time and the camera, and, where that is wanted, without
// the parts that were cropped away. Used where the file holds the pictures themselves (the web page, and paper or a PDF by the browser);
// where slides are drawn into pixels there is nothing of a picture left but what is seen.

import type { Crop, Deck, Element, ExportWarning, Slide } from "@kasten-slides/wasm";
import { cutPicture, picturePaths, plainPicture } from "@kasten-slides/wasm";

import { isAnimationPath } from "../animation/use.ts";
import type { ImageUrl } from "../render/index.ts";
import { cropFrame } from "../render/crop.ts";
import { VIDEO_FILE, mimeOf } from "./html-assets.ts";
import { posterPaths } from "./posters.ts";

export type ReadPicture = (path: string) => Promise<Uint8Array | undefined>;

export interface SafePictures {
  /** The deck, its cropped pictures replaced by what is left of them. */
  deck: Deck;
  /** Reads a picture of that deck, ready to go in a file. Other files (fonts) are read as they are. */
  read: ReadPicture;
  /** What could not be taken out, in words for a person. Filled as the pictures are read. */
  warnings: ExportWarning[];
}

const told = (message: string): ExportWarning => ({ slide: null, element: null, message });

/** Whether the bytes are a picture that can hold more than what is seen. An SVG is cleaned where it is drawn. */
const isPhoto = (path: string, bytes: Uint8Array): boolean => ![null, "image/svg+xml"].includes(mimeOf(path, bytes));

export async function safePictures(whole: Deck, read: ReadPicture, cropped = true): Promise<SafePictures> {
  const warnings: ExportWarning[] = [];
  const left = new Map<string, { path: string; bytes: Uint8Array } | null>();

  const cut = async (path: string, crop: Crop): Promise<string | null> => {
    const key = JSON.stringify([path, crop.left, crop.top, crop.right, crop.bottom]);
    let made = left.get(key);
    if (made === undefined) {
      const bytes = await read(path).catch(() => undefined);
      const rest = bytes && isPhoto(path, bytes) ? cutPicture(bytes, crop) : undefined;
      // One that is not there is told of by whoever draws it.
      if (bytes && !rest) warnings.push(told(`The part of the picture ${path} that was cropped away is still in the file: the picture moves, or is a drawing.`));
      made = rest ? { path: `cropped-${left.size + 1}/${path}`, bytes: rest } : null;
      left.set(key, made);
    }
    return made?.path ?? null;
  };

  const without = async (element: Element): Promise<Element> => {
    if (element.type === "group") return { ...element, children: await all(element.children) };
    if (element.type !== "image" || !element.crop || !element.src || isAnimationPath(element.src) || !cropFrame(element.crop)) return element;
    const src = await cut(element.src, element.crop);
    if (src === null) return element;
    const { crop: _gone, ...rest } = element;
    return { ...rest, src } as Element;
  };
  // One picture after the other: each is large while it is cut.
  const all = async (elements: readonly Element[]): Promise<Element[]> => {
    const out: Element[] = [];
    for (const element of elements) out.push(await without(element));
    return out;
  };

  const cutDeck = async (): Promise<Deck> => {
    const slides: Slide[] = [];
    // Hidden slides are in none of these files.
    for (const slide of whole.slides) slides.push(slide.hidden ? slide : { ...slide, elements: await all(slide.elements) });
    const layouts = [];
    for (const layout of whole.theme.layouts ?? []) layouts.push(layout.elements ? { ...layout, elements: await all(layout.elements) } : layout);
    return { ...whole, slides, theme: { ...whole.theme, ...(whole.theme.master ? { master: await all(whole.theme.master) } : {}), ...(whole.theme.layouts ? { layouts } : {}) } };
  };
  const deck = cropped ? await cutDeck() : whole;

  const made = new Map([...left.values()].flatMap((one) => (one ? [[one.path, one.bytes] as const] : [])));
  return {
    deck,
    warnings,
    async read(path) {
      const own = made.get(path);
      if (own) return own;
      const bytes = await read(path);
      if (!bytes || !isPhoto(path, bytes)) return bytes;
      const plain = plainPicture(bytes);
      if (!plain) warnings.push(told(`The picture ${path} could not be read to its end, so it may still say where and when it was taken.`));
      return plain ?? bytes;
    },
  };
}

export interface SafeAddresses {
  deck: Deck;
  imageUrl: ImageUrl;
  warnings: ExportWarning[];
  /** Lets go of the pictures, once the paper is printed. */
  release(): void;
}

/** The same for what the browser prints: a PDF it makes holds a photograph as the file it was given. `imageUrl` has the rest of the pictures. */
export async function safeAddresses(whole: Deck, imageUrl: ImageUrl, read: ReadPicture): Promise<SafeAddresses> {
  const { deck, read: safely, warnings } = await safePictures(whole, read);
  const made = new Map<string, string>();
  for (const path of new Set([...picturePaths(deck), ...posterPaths(deck)])) {
    if (isAnimationPath(path) || VIDEO_FILE.test(path)) continue;
    const bytes = await safely(path).catch(() => undefined);
    if (bytes && isPhoto(path, bytes)) made.set(path, URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeOf(path, bytes) ?? "" })));
  }
  return {
    deck,
    warnings,
    imageUrl: (path) => made.get(path) ?? imageUrl(path),
    release: () => {
      for (const address of made.values()) URL.revokeObjectURL(address);
      made.clear();
    },
  };
}
