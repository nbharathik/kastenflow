// How large the pictures of a talk are, which its slides are laid out by. A size comes with the picture; until then the slide is made
// without it, and once more when it is known.

import type { TalkSlide } from "@kasten-slides/wasm";

import { resolveLink } from "../../lib/vault/assets";
import { fileUrl } from "../../lib/vault/file-url";

export type Sizes = Record<string, [number, number]>;

/** Known sizes by path; null for a picture that cannot be read. */
const known = new Map<string, [number, number] | null>();
const waiting = new Map<string, Promise<void>>();

const PICTURE = /!\[[^\]]*\]\(\s*(?:<([^>]+)>|([^)\s]+))/g;
const FENCE = /^ {0,3}(?:`{3,}|~{3,})/;

/** The slides of the page at `from` with their pictures named as a deck names them, from the vault's top: a page says where one is from its
 * own folder (`../assets/x.png`), and a deck has no such place. */
export function fromTheTop(plan: TalkSlide[], from: string): TalkSlide[] {
  const named = (block: string): string => {
    if (!block.includes("![") || FENCE.test(block)) return block;
    return block.replace(PICTURE, (whole, angled?: string, bare?: string) => {
      const link = angled ?? bare!;
      const path = link.startsWith("assets/") ? null : resolveLink(from, link);
      return path === null ? whole : `${whole.slice(0, whole.lastIndexOf(angled === undefined ? link : `<${link}`))}<${path}>`;
    });
  };
  return plan.map((one) => (one.shows.some((block) => block.includes("![")) ? { ...one, shows: one.shows.map(named) } : one));
}

/** The pictures a slide shows, as the page writes their paths. */
export const picturesOf = (one: Pick<TalkSlide, "shows">): string[] =>
  one.shows.flatMap((block) => (block.includes("![") ? [...block.matchAll(PICTURE)].map((found) => found[1] ?? found[2]!) : []));

const plain = (path: string): string => {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
};

function read(path: string): Promise<void> {
  const under = waiting.get(path);
  if (under) return under;
  const url = fileUrl(path) ?? fileUrl(plain(path));
  if (!url) {
    known.set(path, null);
    return Promise.resolve();
  }
  const done = new Promise<void>((resolve) => {
    const image = new Image();
    const end = (size: [number, number] | null) => {
      known.set(path, size);
      waiting.delete(path);
      resolve();
    };
    image.onload = () => end(image.naturalWidth > 0 && image.naturalHeight > 0 ? [image.naturalWidth, image.naturalHeight] : null);
    image.onerror = () => end(null);
    image.src = url;
  });
  waiting.set(path, done);
  return done;
}

/** The sizes known of the pictures in `plan`. */
export function sizesIn(plan: readonly Pick<TalkSlide, "shows">[]): Sizes {
  const sizes: Sizes = {};
  for (const path of plan.flatMap(picturesOf)) {
    const size = known.get(path);
    if (size) sizes[path] = size;
  }
  return sizes;
}

/** Tells a slide whose picture has a size now from the same slide before it had. */
export const sizesMark = (one: Pick<TalkSlide, "shows">): string =>
  picturesOf(one)
    .map((path) => `|${known.get(path)?.join("x") ?? ""}`)
    .join("");

/** Reads the sizes not known yet; null when there is none to wait for. */
export function readSizes(plan: readonly Pick<TalkSlide, "shows">[]): Promise<void> | null {
  const missing = plan.flatMap(picturesOf).filter((path) => !known.has(path));
  return missing.length === 0 ? null : Promise.all(missing.map(read)).then(() => {});
}

/** The sizes of the pictures in `plan`, waiting for the ones not known at most `patience` ms. */
export async function sizesFor(plan: readonly Pick<TalkSlide, "shows">[], patience: number): Promise<Sizes> {
  const read = readSizes(plan);
  if (read) await Promise.race([read, new Promise((resolve) => setTimeout(resolve, patience))]);
  return sizesIn(plan);
}
