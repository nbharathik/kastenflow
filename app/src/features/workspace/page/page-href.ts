// The page an ordinary Markdown link leads to: `[Rome](../library/rome.md)`,
// as other apps write links between pages, from the page at `from`.

import type { NoteMeta } from "../../../lib/vault/types";

/** `text` with its %-escapes read; one written by hand with a bare % is taken as it is. */
function read(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** The page behind `href`; null when it leads elsewhere, out of the vault, or to a page that is not there. */
export function pageOfHref(href: string, from: string, notes: readonly NoteMeta[]): NoteMeta | null {
  const target = read(href.split("#")[0] ?? "");
  if (!/\.(?:md|markdown)$/i.test(target) || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) return null;
  const parts = target.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const part of target.split("/")) {
    if (part === "..") {
      if (parts.pop() === undefined) return null;
    } else if (part && part !== ".") parts.push(part);
  }
  const path = parts.join("/").normalize("NFC");
  return notes.find((n) => n.path.normalize("NFC") === path) ?? null;
}
