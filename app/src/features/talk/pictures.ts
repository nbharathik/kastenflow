// How large the pictures of a talk are, which its slides are laid out by. A size comes with the picture; until then the slide is made
// without it, and once more when it is known.

import type { TalkSlide } from "@kasten-slides/wasm";

import { resolveLink } from "../../lib/vault/assets";
import { fileUrl } from "../../lib/vault/file-url";

export type Sizes = Record<string, [number, number]>;

/** Known sizes by path; null for a picture that cannot be read. */
const known = new Map<string, [number, number] | null>();
const waiting = new Map<string, Promise<void>>();

/** A picture's words and the start of its link: in angle brackets, or up to a space or the bracket that closes it. */
const PICTURE = /(!\[(?:\\.|\[[^\]]*\]|[^\]\\])*\]\(\s*)(?:<((?:\\.|[^>\\])+)>|((?:\\.|\([^()\s]*\)|[^()\s\\])+))/g;
/** A picture by its name, `![[photo.png|words]]`. */
const BY_NAME = /!\[\[([^[\]|#]+\.(?:png|jpe?g|gif|webp|svg|avif))(?:\|([^[\]]*))?\]\]/gi;
const FENCE = /^ {0,3}(?:`{3,}|~{3,})/;

/** A link as it is meant, without the marks of Markdown: `a\(1\).png` is `a(1).png`. */
const unmarked = (link: string): string => link.replace(/\\([!-/:-@[-`{-~])/g, "$1");

/** A name as a link has it: a `%` that is part of it is not the start of a code. */
const asLink = (path: string): string => path.replaceAll("%", "%25");

/** `![[photo.png]]` as any picture: a name alone is one in assets/, and with a folder it starts at the vault's top. */
function byName(_: string, name: string, words = ""): string {
  const at = /^(?:\.|\/|assets\/)/.test(name) ? "" : name.includes("/") ? "/" : "assets/";
  return `![${/^\d+(?:x\d+)?$/.test(words) ? "" : words}](<${at}${asLink(name)}>)`;
}

/** The slides of the page at `from` with their pictures named as a deck names them, from the vault's top: a page says where one is from its
 * own folder (`../assets/x.png`), and a deck has no such place. */
export function fromTheTop(plan: TalkSlide[], from: string): TalkSlide[] {
  const named = (block: string): string => {
    if (!block.includes("![") || FENCE.test(block)) return block;
    return block.replace(BY_NAME, byName).replace(PICTURE, (whole, before: string, angled?: string, bare?: string) => {
      const link = unmarked(angled ?? bare!);
      const path = resolveLink(link.startsWith("assets/") ? "" : from, link);
      return path === null || path === link ? whole : `${before}<${asLink(path)}>`;
    });
  };
  return plan.map((one) => (one.shows.some((block) => block.includes("![")) ? { ...one, shows: one.shows.map(named) } : one));
}

/** A link's codes (`%20`) as the letters they stand for. */
const plain = (link: string): string => {
  try {
    return decodeURI(link);
  } catch {
    return link;
  }
};

/** The pictures a slide shows, by the names the slide gives them. */
export const picturesOf = (one: Pick<TalkSlide, "shows">): string[] =>
  one.shows.flatMap((block) => (block.includes("![") ? [...block.matchAll(PICTURE)].map((found) => plain(unmarked(found[2] ?? found[3]!))) : []));

function read(path: string): Promise<void> {
  const under = waiting.get(path);
  if (under) return under;
  const url = fileUrl(path);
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
