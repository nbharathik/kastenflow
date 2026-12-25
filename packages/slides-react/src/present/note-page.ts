// A page that the speaker notes link to, read in the presenter's window. That window has no host: it asks the show, whose window has one, and
// is given the page's words. The audience sees nothing of it.

import { pageBody, pageSection } from "@kasten-slides/wasm";

import type { SlidesHost } from "../editor/host.ts";
import { nameOfPath } from "../pages/follow.ts";

/** What is asked (a page, at a heading), and with `title` and `markdown` what is answered. */
export interface NotePageWord {
  path: string;
  section: string | null;
  title?: string;
  markdown?: string;
}

export function readNotePage(value: unknown): NotePageWord | null {
  if (typeof value !== "object" || value === null) return null;
  const { path, section, title, markdown } = value as Record<string, unknown>;
  if (typeof path !== "string" || path === "") return null;
  return {
    path,
    section: typeof section === "string" && section !== "" ? section : null,
    ...(typeof title === "string" && typeof markdown === "string" ? { title, markdown } : {}),
  };
}

/** The page's words for the presenter's window; when it cannot be read, words that say so. */
export async function answerNotePage(host: Partial<Pick<SlidesHost, "readPage">> | undefined, { path, section }: NotePageWord): Promise<NotePageWord> {
  const page = await host?.readPage?.(path).catch(() => undefined);
  if (!page) return { path, section, title: nameOfPath(path), markdown: "This page could not be found. It may have been moved or deleted." };
  const body = pageBody(page.markdown);
  // A heading that was renamed since still leads to its page.
  const part = section === null ? null : pageSection(body, section);
  return { path, section, title: page.title || nameOfPath(path), markdown: part ?? body };
}
