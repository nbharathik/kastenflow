// What the Highlights view does with one highlight or with many picked ones,
// of PDFs and of saved pages alike. Each step over many says once what became
// of them, and takes all of them back with one Undo.

import type { DraggedWords } from "../../workspace/drag";
import { howFrom, useWorkspace, type OpenHow } from "../../workspace/store";
import { untouched } from "../../workspace/undo";
import { insist, undoMany } from "../../workspace/undo-many";
import { noteAt } from "../../workspace/tree";
import { showTextHighlight } from "../../annotations/highlight-spot";
import { copyMarkLink, copyWords, editMark, markCard, removeMark } from "../../annotations/page-marks";
import { pdfLink, textHighlightLink } from "../../../lib/kasten-links";
import type { HighlightColor, NoteFile } from "../../../lib/vault/types";
import { showSpot } from "../highlight-request";
import { partsOf, useSources } from "../store";
import { count } from "./cover";
import { type Mark, pageWords } from "./marks";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const short = (m: Mark) => (m.text.length > 40 ? `${m.text.slice(0, 40).trimEnd()}…` : m.text);

/** Opens the PDF or the page at the highlight. */
export function openMark(m: Mark, how?: OpenHow): void {
  if (m.kind === "pdf") showSpot({ source: m.path, page: m.page, highlight: m.highlight.id }, how);
  else showTextHighlight(m.path, m.highlight.id, how);
}

export const openCard = (m: Mark, event?: Parameters<typeof howFrom>[0]): void => {
  if (m.card) useWorkspace.getState().openPath(m.card, event ? howFrom(event) : undefined);
};

/** A highlight as it is dragged: a card on a board, a quotation in a page. */
export function draggedMark(m: Mark): DraggedWords {
  const { id } = m.highlight;
  const page = m.kind === "page" ? noteAt(useWorkspace.getState().notes, m.path)?.id : null;
  return { source: m.path, id, text: m.text, from: m.kind === "pdf" ? `${m.title}, p. ${m.page}` : m.title, link: m.kind === "pdf" ? pdfLink(m.path, m.page, id) : page ? textHighlightLink(page, id) : null };
}

/** The highlights as Markdown quotes, each with where it is from. */
export function quotesOf(marks: readonly Mark[]): string {
  return marks
    .map((m) => {
      const quote = m.text.split(/\r?\n/).map((line) => `> ${line}`).join("\n");
      const page = pageWords(m);
      return `${quote}\n\n— ${m.title}${page ? `, ${page.toLowerCase()}` : ""}${m.comment ? `\n\n${m.comment}` : ""}`;
    })
    .join("\n\n");
}

export const copyMarks = (marks: readonly Mark[]): void => copyWords(quotesOf(marks), marks.length === 1 ? "Copied the highlight" : `Copied ${count(marks.length, "highlight")}`);

export const copyLink = (m: Mark): void => (m.kind === "pdf" ? copyWords(pdfLink(m.path, m.page, m.highlight.id), "Copied the link to this highlight") : copyMarkLink(m.path, m.highlight.id));

const cardOf = (m: Mark): Promise<NoteFile | null> => (m.kind === "pdf" ? useSources.getState().card(m.path, m.highlight.id) : markCard(m.path, m.highlight.id));

/** Makes a card of each highlight that has none. */
export async function makeCards(marks: readonly Mark[]): Promise<void> {
  const made: NoteFile[] = [];
  for (const m of marks.filter((m) => !m.card)) {
    const card = await cardOf(m);
    // It said why; the others would most likely say the same.
    if (!card) break;
    made.push(card);
  }
  if (made.length === 0) return;
  const { toast, trash } = useWorkspace.getState();
  toast(made.length === 1 ? "Made a card" : `Made ${made.length} cards`, {
    label: "Undo",
    run: undoMany(made, {
      name: (card) => card.meta.title,
      back: async (card) => (await untouched(card)) && insist((say) => trash(card.meta.path, true, say)),
      did: "moved to the trash",
      gone: "was written in since",
      then: () => Promise.all([useSources.getState().loadAll(), useSources.getState().loadPages()]),
    }),
  });
}

const colour = (m: Mark, color: HighlightColor): Promise<unknown> => (m.kind === "pdf" ? useSources.getState().edit(m.path, m.highlight.id, { color }) : editMark(m.path, m.highlight.id, { color }));

/** The colour a highlight has now, or null when it is gone. */
function colourNow(m: Mark): string | null {
  const { highlights, pages } = useSources.getState();
  const list: readonly { id: string; color: string }[] = m.kind === "pdf" ? (highlights[m.path] ?? []) : (pages?.find((p) => p.path === m.path)?.highlights ?? []);
  return list.find((h) => h.id === m.highlight.id)?.color ?? null;
}

export async function colourMarks(marks: readonly Mark[], color: HighlightColor): Promise<void> {
  const changed: Mark[] = [];
  for (const m of marks.filter((m) => m.highlight.color !== color)) {
    if (!(await colour(m, color))) break;
    changed.push(m);
  }
  if (changed.length === 0) return;
  useWorkspace.getState().toast(changed.length === 1 ? "Changed the colour" : `Changed the colour of ${count(changed.length, "highlight")}`, {
    label: "Undo",
    run: undoMany(changed, {
      name: short,
      back: async (m) => {
        if (colourNow(m) !== color) return false;
        if (!(await colour(m, m.color))) throw new Error("It was not saved");
        return true;
      },
      did: "changed back",
      gone: "was changed since",
    }),
  });
}

/** Takes highlights away; a single one says so by itself. */
export async function removeMarks(marks: readonly Mark[]): Promise<void> {
  const { client, toast } = useWorkspace.getState();
  const sources = useSources.getState();
  const [only] = marks;
  if (!client || !only) return;
  if (marks.length === 1) return void (only.kind === "pdf" ? sources.remove(only.path, only.highlight.id) : removeMark(only.path, only.highlight));
  // What each was, with all its parts, for the way back.
  const gone: { mark: Mark; back(): Promise<unknown> }[] = [];
  for (const m of marks) {
    if (m.kind === "pdf") {
      const parts = partsOf(useSources.getState().highlights[m.path] ?? [], m.highlight.id);
      if (!(await sources.remove(m.path, m.highlight.id, true))) break;
      gone.push({ mark: m, back: () => sources.putBack(m.path, parts) });
    } else {
      try {
        await client.removeTextHighlight(m.path, m.highlight.id);
      } catch (err) {
        toast(`The highlight was not removed: ${message(err)}`, "failed");
        break;
      }
      gone.push({ mark: m, back: () => client.putBackTextHighlight(m.path, m.highlight) });
    }
  }
  const pagesToo = gone.some(({ mark }) => mark.kind === "page");
  if (pagesToo) await sources.loadPages();
  if (gone.length === 0) return;
  toast(`Removed ${count(gone.length, "highlight")}`, {
    label: "Undo",
    run: undoMany(gone, {
      name: ({ mark }) => short(mark),
      back: async ({ back }) => {
        await back();
        return true;
      },
      did: "put back",
      gone: "was already back",
      then: () => pagesToo && sources.loadPages(),
    }),
  });
}
