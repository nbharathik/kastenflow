// Links to one block of a page (`[[Page#^name]]`): the blocks a page has to
// offer, giving one of them a name, and copying the link to a block of the page
// that is open. What a page's blocks say is read once per version of it.

import { setCapped } from "../../../lib/lru";
import type { VaultClient } from "../../../lib/vault/types";
import type { BlockChoice, LinkProvider, PageBlockList } from "../../pages/editor/links";
import { retarget } from "../../pages/editor/links";
import { blocksOf, firstWords } from "../../pages/markdown/block-names";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { linkFor } from "../links";
import { readable, titleOf } from "../names";
import { useWorkspace } from "../store";
import { noteAt } from "../tree";
import { flushPath, passTyping } from "./open-page";
import { linkedNote } from "./page-links";
import type { PageSession } from "./page-session";

/** How much of a block's words is shown. */
const MOST_WORDS = 80;
/** Pages whose blocks are kept at most; the rest are read again when asked for. */
const MOST = 60;

const cut = (text: string) => (text.length > MOST_WORDS ? `${text.slice(0, MOST_WORDS).trimEnd()}…` : text);

/** The blocks of a page's body that a link can go to, by their words. */
export function choicesIn(body: string): BlockChoice[] {
  const lines = body.split(/\r?\n/);
  return blocksOf(body)
    .filter((block) => block.kind !== "list")
    .map((block) => {
      const words = firstWords(lines, block);
      return { line: block.from, name: block.name, words: cut(block.kind === "code" || block.kind === "math" ? words : readable(words)) };
    })
    .filter((block) => block.words !== "")
    .sort((a, b) => a.line - b.line);
}

const cache = new Map<string, { stamp: number; list: PageBlockList }>();
const reading = new Set<string>();

const stampOf = (path: string) => noteAt(useWorkspace.getState().notes, path)?.modified ?? 0;

function blocksAt(path: string, then: () => void): PageBlockList | null {
  const known = cache.get(path);
  if (known && known.stamp === stampOf(path)) return known.list;
  const { client } = useWorkspace.getState();
  if (!client || reading.has(path)) return null;
  reading.add(path);
  const stamp = stampOf(path);
  const keep = (list: PageBlockList) => {
    reading.delete(path);
    setCapped(cache, path, { stamp, list }, MOST);
    then();
  };
  client.read(path).then(
    (file) => keep({ base: file.hash, blocks: choicesIn(splitFrontmatter(file.text).body) }),
    () => keep({ base: "", blocks: [] }),
  );
  return null;
}

export function blockLinks(client: VaultClient, session: PageSession): Pick<LinkProvider, "blocks" | "nameBlock" | "blockWords" | "copyBlock"> {
  return {
    blocks: (page, then) => {
      if (!page.path) return { base: "", blocks: [] };
      return page.path === session.path ? "own" : blocksAt(page.path, then);
    },
    blockWords: (target, name) => {
      const path = linkedNote(session.path, target)?.path;
      const known = path ? cache.get(path) : undefined;
      const wanted = name.replace(/^\^/, "").toLowerCase();
      return (path && known?.stamp === stampOf(path) && known.list.blocks.find((block) => block.name?.toLowerCase() === wanted)?.words) || null;
    },
    nameBlock: async (page, base, line) => {
      if (!page.path) return null;
      try {
        const { name, note } = await client.nameBlock(page.path, base, line);
        cache.delete(page.path);
        useWorkspace.getState().noteChanged(note.meta);
        return name;
      } catch (err) {
        const why = err instanceof Error ? err.message : String(err);
        cache.delete(page.path);
        useWorkspace.getState().toast(`The link goes to the page, not to the block: ${why}`, "failed");
        return null;
      }
    },
    copyBlock: (name) => {
      const { toast, notes } = useWorkspace.getState();
      const note = noteAt(notes, session.path);
      if (!note) return toast("This page is not saved yet. Save it, then try again");
      // The name is in the file as soon as the link can be used.
      passTyping(session);
      flushPath(session.path).catch(() => {
        // The page says itself that it could not be saved, and tries again.
      });
      const link = `[[${retarget(`#^${name}`, linkFor(note, notes).slice(2, -2), titleOf(note))}]]`;
      void navigator.clipboard?.writeText(link).then(
        () => toast("Copied the link to this block"),
        () => toast("The link could not be copied", "failed"),
      );
    },
  };
}
