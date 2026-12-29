// A smart page made from inside another page, in one step: it is made beside
// that page (in its project), its embed goes to the spot it was asked for, and
// one Undo takes back both. The page goes to the trash, and only while nothing
// was written in it; from the page around it the embed alone is taken out, so
// nothing typed meanwhile is lost.

import { inTauri } from "../../../lib/api";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { nowAt } from "../../workspace/drafts";
import { flushPath, pageFor, passTyping, reloadOpenPage } from "../../workspace/page/open-page";
import { pageLink, pageLinks } from "../../workspace/page/page-links";
import { reloadLists } from "../../workspace/reload";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { untouched } from "../../workspace/undo";
import { type AuthorBackend, type MadeSmart, sentence, tauriAuthorBackend } from "../author/backend";
import { NEEDS_APP } from "../author/words";
import { projectOfPath } from "../availability";
import type { MadeEmbed } from "./sources";

/** `body` without the first `![[embed]]`: its line goes with it, and the blank line after that, when it stood alone; null when it is not there. */
export function withoutEmbed(body: string, embed: string): string | null {
  const text = `![[${embed}]]`;
  const at = body.indexOf(text);
  if (at < 0) return null;
  const start = body.lastIndexOf("\n", at) + 1;
  const next = body.indexOf("\n", at);
  const end = next < 0 ? body.length : next + 1;
  if (body.slice(start, end).trim() !== text) return body.slice(0, at) + body.slice(at + text.length);
  const blank = /^[ \t]*\r?\n/.exec(body.slice(end))?.[0].length ?? 0;
  return body.slice(0, start) + body.slice(end + blank);
}

/** Takes the embed out of the saved page at `path`, for when its editor has gone; whatever else is on the page stays. */
async function takeOutOfFile(path: string, embed: string): Promise<void> {
  const { client } = useWorkspace.getState();
  if (!client) return;
  passTyping(pageFor(path) ?? null);
  await flushPath(path);
  const file = await client.read(path);
  const body = withoutEmbed(splitFrontmatter(file.text).body, embed);
  if (body === null) return;
  await client.saveBody(path, body, file.hash);
  reloadOpenPage(path);
}

/** Makes the page in `project`; in the library when the folder is not a project. The first refusal is the one that is said. */
async function make(author: AuthorBackend, starter: string, project: string | null): Promise<MadeSmart> {
  try {
    return await author.newPage(starter, project);
  } catch (err) {
    if (project === null) throw err;
    return author.newPage(starter, null).catch(() => Promise.reject(err));
  }
}

/** Makes a smart page from `starter` beside the page at `page`, for its embed; null when it was refused, which has been said. */
export async function makeSmartBeside(page: string, starter: string, backend?: AuthorBackend): Promise<MadeEmbed | null> {
  const { toast, notes, client } = useWorkspace.getState();
  if (!backend && !inTauri()) {
    toast(NEEDS_APP);
    return null;
  }
  let made: MadeSmart;
  try {
    made = await make(backend ?? tauriAuthorBackend, starter, noteAt(notes, page)?.project ?? projectOfPath(page));
  } catch (err) {
    toast(`The smart page could not be made: ${sentence(err)}`, "failed");
    return null;
  }
  // The embed is drawn from the list of pages, so that has to hold the new one first. A list that cannot be read now is read
  // again at the next change; the page is made all the same.
  await reloadLists().catch(() => {});
  const note = noteAt(useWorkspace.getState().notes, made.page);
  const embed = note ? (pageLinks(() => page).linkText?.(pageLink(note, useWorkspace.getState().notes)) ?? made.title) : made.title;
  const hash = (await client?.read(made.page).catch(() => null))?.hash;

  return {
    embed,
    placed(takeOut) {
      const undo = {
        label: "Undo" as const,
        fits: () => note !== undefined && hash !== undefined && untouched({ meta: note, hash }),
        run: async (say: Parameters<ReturnType<typeof useWorkspace.getState>["trash"]>[2]) => {
          // The page first: when it cannot go, its embed stays too.
          if (!(await useWorkspace.getState().trash(made.page, true, say))) return false;
          try {
            if (takeOut && !takeOut()) await takeOutOfFile(nowAt(page), embed);
            say?.(`Took “${made.title}” back out`);
          } catch {
            // The page is in the trash by now: what is left is one line that shows nothing.
            say?.(`“${made.title}” is in the trash. Its line is still on the page: remove it by hand.`);
          }
          return true;
        },
      };
      if (takeOut) toast(`Added “${made.title}” to this page`, undo);
      else toast(`Made “${made.title}”. Its place on this page is gone, so it was not added.`, undo);
    },
  };
}
