// "To the journal": an item's words go to the end of today's page, and then
// the item goes to the trash. In that order, and the second only once the first
// is written: whatever fails, the words are in at least one of the two places.
// One Undo takes both back, the item first.

import { stampDay } from "../../lib/dates";
import type { NoteMeta } from "../../lib/vault/types";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { readable, titleOf } from "../workspace/names";
import { flushPath, reloadOpenPage } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";
import { childrenOf } from "../workspace/tree";
import type { Say } from "../workspace/undo";
import type { Taken } from "./changes";

const web = (value: unknown): string | null => (typeof value === "string" && /^https?:\/\/\S+$/i.test(value.trim()) ? value.trim() : null);

/** What of an item goes into the journal: its title (a link, where it was kept from a page) and its text. A title that only repeats how the text starts is left out. */
export function entryOf(note: NoteMeta, body: string): string {
  const text = body.replace(/^(?:[ \t]*\r?\n)+/, "").trimEnd();
  const title = titleOf(note).trim();
  const url = web(note.props.url);
  const start = readable((text.split(/\r?\n/, 1)[0] ?? "").trim());
  const repeats = text !== "" && (title === "Quick note" || start.startsWith(title.replace(/…$/, "")));
  const lead = url ? `[${title.replace(/[[\]]/g, "\\$&")}](${url.replace(/[()]/g, (c) => (c === "(" ? "%28" : "%29"))})` : repeats ? "" : title;
  return [lead, text].filter(Boolean).join("\n\n");
}

/** `body` without the last `entry` in it and the empty line put before it; null when it is not there as it was written. */
export function withoutEntry(body: string, entry: string): string | null {
  const eol = body.includes("\r\n") ? "\r\n" : "\n";
  // The text goes in as it is, or with the page's own line breaks.
  const chunk = [entry, entry.replace(/\r?\n/g, eol)].find((text) => body.includes(text));
  if (chunk === undefined) return null;
  const at = body.lastIndexOf(chunk);
  const before = body.slice(0, at).replace(/[\r\n]+$/, "");
  const after = body.slice(at + chunk.length).replace(/^\r?\n/, "");
  return (before && before + eol) + (after.trim() ? (before && eol) + after.replace(/^(?:\r?\n)+/, "") : "");
}

/** Takes `entry` off the end of the journal page at `path`. Where it was changed since, it stays: it is the person's now. */
async function takeOff(path: string, entry: string, say: Say): Promise<void> {
  const { client, noteChanged } = useWorkspace.getState();
  if (!client) throw new Error("No vault is open");
  await flushPath(path);
  const page = await client.read(path);
  const body = withoutEntry(splitFrontmatter(page.text).body, entry);
  if (body === null) return say("Its text stays in the journal too, as it was changed there");
  const saved = await client.saveBody(path, body, page.hash);
  noteChanged(saved.note.meta);
  reloadOpenPage(path);
}

/** Moves the words of `note` to the journal page of `day`. Throws when they could not be written there; `left` says why the item is still in the Inbox although they are. */
export async function toJournal(note: NoteMeta, day: string): Promise<Taken & { left?: string }> {
  const { client, notes, noteChanged, trash } = useWorkspace.getState();
  if (!client) throw new Error("No vault is open");
  const title = titleOf(note);
  if (childrenOf(notes, note).length > 0) throw new Error(`“${title}” has pages inside it. Move it somewhere else instead`);
  await flushPath(note.path);
  const entry = entryOf(note, splitFrontmatter((await client.read(note.path)).text).body);
  const page = await client.journalAppend(day, entry);
  noteChanged(page.meta);

  const said: string[] = [];
  const trashed = await trash(note.path, true, (text) => void said.push(text));
  // A second try goes on from where the first stopped.
  let away = trashed;
  const back = async (say: Say): Promise<boolean> => {
    if (away) {
      if (!(await useWorkspace.getState().restore(away, say))) return false;
      away = null;
    }
    await takeOff(page.meta.path, entry, say);
    return true;
  };
  if (trashed) return { note, back };
  return { note, back, left: `“${title}” is in the journal of ${stampDay(day)}, and also still in the Inbox: ${said.at(-1) ?? "it could not be moved to the trash"}` };
}
