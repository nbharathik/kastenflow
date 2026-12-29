// Puts an animation on a page from outside its editor: as a picture at the end of the page or under one of its headings. It is one edit of
// the vault, made on the page as its open editor has it, and Undo takes out the picture and the file.

import type { NoteFile, VaultClient } from "../../../lib/vault/types";
import { relativeLink } from "../../../lib/vault/assets";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { flushPath, takeIn } from "../../workspace/page/open-page";
import { useWorkspace } from "../../workspace/store";
import { NoLongerFits } from "../../workspace/take-back";

/** The headings of a page's text, in order; those in code are none. */
export function headingsOf(body: string): string[] {
  const out: string[] = [];
  let fence: string | null = null;
  for (const line of body.split(/\r?\n/)) {
    const mark = /^\s{0,3}(```|~~~)/.exec(line)?.[1];
    if (mark && (fence === null || fence === mark)) fence = fence === null ? mark : null;
    const heading = fence === null && /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading && heading[1]) out.push(heading[1]);
  }
  return out;
}

const UNDER = /\b(?:under|below|beneath|after|section)\b/i;
const THIS = /\b(?:this|that)\s+(?:heading|section|title|part)\b|\b(?:right\s+)?here\b/i;
const flat = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** The heading somebody means with their words: one of the page they name, or with "this heading" the one they are at. Null: the end of the page. */
export function headingMeant(words: string, headings: readonly string[], at: string | null): string | null {
  const from = UNDER.exec(words);
  if (from) {
    const after = ` ${flat(words.slice(from.index + from[0].length))} `;
    const named = headings.filter((heading) => flat(heading) && after.includes(` ${flat(heading)} `));
    if (named.length > 0) return named.reduce((a, b) => (b.length > a.length ? b : a));
  }
  return at && THIS.test(words) && headings.includes(at) ? at : null;
}

function landed(note: NoteFile): void {
  useWorkspace.getState().noteChanged(note.meta);
  takeIn(note);
}

/** What the page shows it with. */
export const pictureLine = (page: string, path: string, title: string): string => `![${title.replace(/[[\]\\]/g, "\\$&")}](<${relativeLink(page, path)}>)`;

/** Adds the animation at `path` to `page`. `words` and `at` (the heading the person is at) say where. Answers how to take it out again. */
export async function addToPage(client: VaultClient, page: string, path: string, title: string, words = "", at: string | null = null): Promise<{ note: NoteFile; heading: string | null; takeOut(): Promise<void> }> {
  // What is typed in the page is written first, so the change is made on the page as it is.
  await flushPath(page);
  const before = splitFrontmatter((await client.read(page)).text).body;
  const heading = headingMeant(words, headingsOf(before), at);
  const line = pictureLine(page, path, title);
  // A section takes the words right after its last line: an empty one makes the picture a block of its own.
  const gap = heading ? (before.includes("\r\n") ? "\r\n" : "\n") : "";
  const note = await client.append(page, gap + line, heading);
  landed(note);
  const after = splitFrontmatter(note.text).body;
  return {
    note,
    heading,
    async takeOut() {
      await flushPath(page);
      const now = await client.read(page);
      const { body } = splitFrontmatter(now.text);
      // Untouched since, the page is as it was, byte for byte; else only the picture goes.
      const without = body === after ? before : withoutLine(body, line);
      if (without === null) throw new NoLongerFits("The page changed since. Take the animation out there.");
      landed((await client.saveBody(page, without, now.hash)).note);
    },
  };
}

/** `body` without the one line that is `line`; null when there is not exactly one. */
function withoutLine(body: string, line: string): string | null {
  const lines = body.split("\n");
  const found = lines.flatMap((l, i) => (l.trimEnd() === line ? [i] : []));
  if (found.length !== 1) return null;
  const at = found[0]!;
  // The empty line that parted it from what follows goes with it.
  lines.splice(at, lines[at + 1]?.trim() === "" ? 2 : 1);
  return lines.join("\n");
}
