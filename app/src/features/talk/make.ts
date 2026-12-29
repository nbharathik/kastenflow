// What becomes of a talk: a show, a deck of its own, a file for PowerPoint, a PDF. Each takes the page as it is now and makes a real deck
// of it in memory, so that all of them go the ways a deck goes.

import { EditorSession, makeFile, presentDeck, presenting, type SlidesHost } from "@kasten-slides/react";
import { DeckEngine, talkPlan, type TalkSlide } from "@kasten-slides/wasm";

import type { NoteMeta, VaultClient } from "../../lib/vault/types";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { readKeys } from "../pages/page/page-meta";
import { kastenHost } from "../slides/kasten-host";
import { useDecks } from "../slides/store";
import { titleOf } from "../workspace/names";
import { flushPath } from "../workspace/page/open-page";
import { SLIDES_THEME } from "../workspace/page/page-layout";
import { useWorkspace } from "../workspace/store";
import { openTalk, type TalkSource } from "./open-talks";
import { fromTheTop, sizesFor } from "./pictures";
import { slideAt } from "./plan";
import { loadTheme, makerFor } from "./theme";

/** A show does not wait for a picture that is slow to come; a file does, for longer. */
const SHOW_WAIT_MS = 400;
const FILE_WAIT_MS = 5000;

/** The talk at `note` as it is written now, also when it is not open. */
async function sourceOf(client: VaultClient, note: NoteMeta): Promise<TalkSource> {
  const open = openTalk(note.path);
  if (open) return open.source();
  const { prefix, body } = splitFrontmatter((await client.read(note.path)).text);
  return { path: note.path, id: note.id, title: titleOf(note), project: note.project ?? null, body, theme: readKeys(prefix).values[SLIDES_THEME] };
}

/** The text of the deck the talk makes, and the slides it has. */
async function made(client: VaultClient, source: TalkSource, patience: number): Promise<{ text: string; plan: TalkSlide[] }> {
  const maker = makerFor(await loadTheme(client, source.theme));
  try {
    const plan = fromTheTop(talkPlan(source.body, source.title), source.path);
    const sizes = await sizesFor(plan, patience);
    return { text: maker.text(plan, { page: source.path, id: source.id, title: source.title }, sizes), plan };
  } finally {
    maker.dispose();
  }
}

const say = (message: string, how?: "failed") => useWorkspace.getState().toast(message, how);

/** The deck in memory with a host that writes nothing: it is shown or exported, and there is no file of it. */
function sessionOf(client: VaultClient, path: string, text: string, more: Partial<SlidesHost> = {}): EditorSession {
  const host: SlidesHost = { ...kastenHost(client, path, "", say), save: async () => ({ status: "saved" }), ...more };
  return new EditorSession(DeckEngine.open(text), host);
}

export interface ShowOptions {
  /** Also opens the presenter's view, with the notes; S opens it during any show. */
  presenter?: boolean;
}

/** Shows the talk, from the slide the caret is in or from the start. */
export async function presentTalk(note: NoteMeta, from: "start" | "current", { presenter = false }: ShowOptions = {}): Promise<void> {
  const { client } = useWorkspace.getState();
  if (!client || presenting()) return;
  const spot = openTalk(note.path)?.spot();
  const { text, plan } = await made(client, await sourceOf(client, note), SHOW_WAIT_MS);
  // Pressed twice, the first one is on its way by now.
  if (presenting()) return;
  const usual = kastenHost(client, note.path, "", say);
  const session = sessionOf(client, note.path, text, {
    // The deck goes when the show is over: a moment later, as the show still says where it ended.
    async willPresent(deck) {
      const finished = await usual.willPresent?.(deck);
      return () => {
        finished?.();
        setTimeout(() => session.dispose(), 0);
      };
    },
  });
  const at = from === "start" || !spot ? 0 : slideAt(plan, spot);
  const first = session.deck.slides[at];
  if (first) session.goTo(first.id);
  await presentDeck(session, session.host, "current", { presenter });
}

/** Makes a deck of its own of the talk and opens it; the page stays as it is. */
export async function makeDeckOf(note: NoteMeta): Promise<void> {
  const { client, openPath, toast } = useWorkspace.getState();
  if (!client) return;
  // The deck remembers what the page said, so the page's file says it too.
  await flushPath(note.path);
  const source = await sourceOf(client, note);
  const { text } = await made(client, source, FILE_WAIT_MS);
  // A deck's name takes no brackets, bars or line breaks.
  const title = source.title.replace(/[[\]|\n\r]/g, " ").replace(/\s+/g, " ").trim() || "Talk";
  const path = await client.createDeck(title, source.project, text);
  await useDecks.getState().load();
  const { hash } = await client.deck(path);
  openPath(path);
  toast(`Made the deck “${title}”`, {
    label: "Undo",
    run: (say) => useWorkspace.getState().trash(path, true, say),
    // A deck that was worked on since stays.
    fits: async () => {
      await flushPath(path);
      return (await client.deck(path)).hash === hash;
    },
  });
}

/** Saves the talk as a PowerPoint file or a PDF, as the deck editor's File menu does. */
export async function exportTalk(note: NoteMeta, format: "pptx" | "pdf"): Promise<void> {
  const { client } = useWorkspace.getState();
  if (!client) return;
  say(format === "pdf" ? "Making the PDF…" : "Making the PowerPoint file…");
  const { text } = await made(client, await sourceOf(client, note), FILE_WAIT_MS);
  const session = sessionOf(client, note.path, text);
  try {
    await makeFile(session.host, (job) => (format === "pdf" ? session.exports.pdf({ steps: "final", notes: false }, job) : session.exports.pptx({}, job)));
  } finally {
    await session.dispose();
  }
}
