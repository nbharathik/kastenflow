// Which pictures of a page are on the web: the window never loads those by
// itself, as that would tell the site which page is being read and when.

import type { Node } from "@milkdown/kit/prose/model";

/** The nodes that show a picture: a block, and one in a line of text. */
export const PICTURES: ReadonlySet<string> = new Set(["image-block", "image"]);

/** The web address a picture's link goes to; null for a file of the vault, data, and anything else. */
export function webAddress(src: unknown): string | null {
  if (typeof src !== "string") return null;
  const link = src.trim();
  if (/^https?:\/\//i.test(link)) return link;
  // As a web page writes "from where I am": here that is the web too.
  return link.startsWith("//") ? `https:${link}` : null;
}

/** The site an address is on, as people say it. */
export function siteOf(address: string): string {
  try {
    return new URL(address).hostname.replace(/^www\./i, "") || "the web";
  } catch {
    return "the web";
  }
}

/** What to call a picture that is not shown: its description, else its caption. */
export const describe = (alt: string, caption: string): string => alt.trim() || caption.trim() || "Picture from the web";

/** The addresses of the pictures in `doc` that are on the web, each once, in the page's order. */
export function webPicturesIn(doc: Node): Set<string> {
  const found = new Set<string>();
  doc.descendants((node) => {
    const address = PICTURES.has(node.type.name) ? webAddress(node.attrs.src) : null;
    if (address) found.add(address);
  });
  return found;
}
