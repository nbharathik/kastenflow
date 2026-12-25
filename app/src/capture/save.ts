// Saving a capture where it was aimed. A web address alone is clipped to
// the Inbox (the page's article becomes the card; a PDF goes to the PDFs), or kept as a plain card
// when the page will not come; sent to a page or the journal it goes in as a
// link, `[Title](address)`, with the page's own title if it can be read in a
// moment and the site's name if not. A to-do goes under the page's "To-dos".
// Everything goes through the same core
// commands as the main window.

import { absoluteAddress, hostName, isAddress, markdownLink } from "../lib/address";
import { webTitle } from "../lib/api";
import { dayFrom } from "../lib/dates";
import type { Thought } from "../lib/read-thought";
import { withoutDay } from "../lib/repeat";
import { appendTodos } from "../lib/todo-section";
import type { VaultClient } from "../lib/vault/types";
import { aimOf, firstLine, placeName, type Target } from "./targets";

export interface Captured {
  path: string;
  title: string;
  /** Where it went, in words. */
  place: string;
  /** It is to be opened, to go on writing. */
  open?: boolean;
  /** A card was made for it, which Undo can take away. */
  made?: boolean;
  /** Only the link was kept: why the page would not come. */
  why?: string;
  /** The page is saved already, in the card at `path`: nothing was saved now. */
  already?: AlreadySaved;
}

export interface AlreadySaved {
  url: string;
  /** The day it was saved, when its card says. */
  day: string | null;
}

/** How long a page's title is waited for before the site's name does. */
const TITLE_WAIT_MS = 4000;

/** The link for a pasted address: its page's title, else the site's name. */
async function linkFor(address: string): Promise<string> {
  const read = webTitle(absoluteAddress(address)).catch(() => null);
  const wait = new Promise<null>((resolve) => setTimeout(() => resolve(null), TITLE_WAIT_MS));
  const title = await Promise.race([read, wait]);
  return markdownLink(title ?? hostName(address), address);
}

/** What a thought put into a page is there: a web address is a link with its page's title. */
export const wordsFor = async (thought: Thought): Promise<string> => (isAddress(thought.markdown) ? linkFor(thought.markdown) : thought.markdown);

/** The name of what was kept, for a notice. */
export const nameOf = (thought: Thought): string => firstLine(thought.todo ? withoutDay(thought.line) : thought.line) || "Quick note";

/** The page a project keeps its to-dos on; null when it has none. */
async function projectPage(client: VaultClient, slug: string): Promise<string | null> {
  return (await client.list()).find((n) => n.kind === "project" && n.project === slug)?.path ?? null;
}

/** The page at `address` as a card, or the card it is saved in already; for a PDF's address, the PDF among the PDFs. */
async function clip(client: VaultClient, address: string, place: string): Promise<Captured> {
  const outcome = await client.clipPage(address);
  if (outcome.kind === "existing") {
    const { path, title, captured } = outcome.existing[0]!;
    return { path, title, place, already: { url: address, day: captured } };
  }
  if (outcome.kind === "saved") {
    const { meta } = outcome.note;
    return { path: meta.path, title: meta.title || hostName(address), place, made: true };
  }
  const { path } = await client.fetchSource(outcome.url);
  return { path, title: path.slice(path.lastIndexOf("/") + 1), place: "your PDFs" };
}

/** Keeps `thought` at `target`; throws what the core says when it cannot. */
export async function saveCapture(client: VaultClient, target: Target, thought: Thought): Promise<Captured> {
  const aim = aimOf(target, thought);
  const place = placeName(aim);
  let why: string | undefined;
  if (aim.kind === "inbox" && isAddress(thought.markdown)) {
    try {
      return await clip(client, thought.markdown.trim(), place);
    } catch (err) {
      // The page would not come (offline, refused, not a page): the link is kept as it was typed.
      why = err instanceof Error ? err.message : String(err);
    }
  }
  const path = aim.kind === "page" ? aim.path : aim.kind === "journal" ? (await client.journal(dayFrom(0))).meta.path : aim.kind === "project" && thought.todo ? await projectPage(client, aim.slug) : null;
  if (path !== null) {
    const note = thought.todo ? (await appendTodos(client, path, thought.markdown)).note : await client.append(path, await wordsFor(thought));
    return { path: note.meta.path, title: note.meta.title || place, place };
  }
  const note = await client.capture(thought.markdown, thought.tags, aim.kind === "project" ? aim.slug : null);
  return { path: note.meta.path, title: note.meta.title || nameOf(thought), place, made: true, ...(why ? { why } : {}) };
}
