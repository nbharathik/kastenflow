// Sources and their highlights, for the reader and the Highlights view:
// read when first needed, changed through the vault client (so kasten-core
// writes every change as a commit), and read again when changed on disk.
// A change is shown at once and saved after; one that could not be saved is
// put back as it was, with a notice.

import { create } from "zustand";

import { isoDay } from "../../lib/dates";
import type { PageHighlights } from "../../lib/vault/annotation-types";
import type { Highlight, HighlightEdit, NewHighlight, NoteFile, SourceChapter, SourceHighlights, SourceInfo, SourceNotes } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { remember, type Say } from "../workspace/undo";
import { isPagePath } from "../../lib/vault/note-name";
import { brief } from "../annotations/brief";

interface SourcesState {
  /** Every PDF in sources/, by title; null until read. */
  list: SourceInfo[] | null;
  /** Highlights by source path, in the order they were made, once read. A
   * passage over several pages is one entry for each page (`partsOf`). */
  highlights: Record<string, Highlight[]>;
  /** By source path: why its highlights file cannot be read. Such a PDF has an empty list of highlights, and still opens. */
  problems: Record<string, string>;
  /** The saved web pages with highlights, by title; null until read. */
  pages: PageHighlights[] | null;
  loadList(): Promise<void>;
  load(source: string): Promise<void>;
  /** Every source and its highlights, in one read. */
  loadAll(): Promise<void>;
  loadPages(): Promise<void>;
  add(source: string, highlight: NewHighlight): Promise<Highlight | null>;
  /** One passage over several pages, a part for each: one highlight to the reader. Answers its first part. */
  addParts(source: string, parts: readonly NewHighlight[]): Promise<Highlight | null>;
  /** Many separate highlights in one change, as from another app; answers how many were kept. */
  addMany(source: string, highlights: readonly NewHighlight[]): Promise<number>;
  edit(source: string, id: string, edit: HighlightEdit): Promise<Highlight | null>;
  /** Takes a highlight away, with all its parts, and offers Undo. `quiet` leaves the notice to the caller. */
  remove(source: string, id: string, quiet?: boolean): Promise<boolean>;
  /** Puts highlights just removed back as they were. Throws when that fails: an undo says why. */
  putBack(source: string, highlights: readonly Highlight[]): Promise<true>;
  /** The highlight's card, made on first asking. */
  card(source: string, id: string): Promise<NoteFile | null>;
  /** Gives the PDF another title and file name; answers its new path. Its tabs, cards and links follow. */
  rename(source: string, title: string, say?: Say): Promise<string | null>;
  /** Moves the PDF to the trash with its highlights, closes its tabs and offers Undo. */
  trash(source: string, say?: Say): Promise<boolean>;
  /** Gathers the PDF's highlights on a page of notes, or adds the new ones to it. */
  notesPage(source: string, chapters: SourceChapter[]): Promise<SourceNotes | null>;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** A source's title: its sidecar's, else its file's name. */
export function sourceTitle(list: readonly SourceInfo[] | null | undefined, path: string): string {
  return list?.find((s) => s.path === path)?.title ?? path.split("/").pop()!.replace(/\.pdf$/i, "");
}

/** The id that stands for the whole highlight: its first part's. */
export const rootOf = (h: Pick<Highlight, "id" | "group">): string => h.group ?? h.id;

/** All parts of the highlight that `id` belongs to, in the order of their pages. */
export function partsOf(list: readonly Highlight[], id: string): Highlight[] {
  const found = list.find((h) => h.id === id);
  return found ? list.filter((h) => rootOf(h) === rootOf(found)) : [];
}

/** One entry for each highlight as the reader sees it: its first part. */
export const firstParts = (list: readonly Highlight[]): Highlight[] => list.filter((h) => rootOf(h) === h.id);

/** Highlights shown before the vault has answered, by the id they have until then, and the ids they get. */
const coming = new Map<string, Promise<Highlight | null>>();
let nextNew = 1;

/** Whether the highlight is shown but not saved yet. */
export const isComing = (id: string): boolean => coming.has(id);

/** The id a highlight has in the vault: one just made is waited for. Null when it could not be kept. */
async function savedId(id: string): Promise<string | null> {
  const made = coming.get(id);
  return made ? ((await made)?.id ?? null) : id;
}

const spot = (h: Highlight) => `${h.page} ${h.color} ${JSON.stringify(h.rects)}`;

/** What the vault has, and those still on their way to it. */
function withComing(read: readonly Highlight[], shown: readonly Highlight[] | undefined): Highlight[] {
  const waiting = shown?.filter((h) => coming.has(h.id)) ?? [];
  if (waiting.length === 0) return [...read];
  const there = new Set(read.map(spot));
  return [...read, ...waiting.filter((h) => !there.has(spot(h)))];
}

type Client = NonNullable<ReturnType<typeof useWorkspace.getState>["client"]>;

/** Runs `op` on the open vault; a failure becomes a toast and null. */
async function attempt<T>(what: string, op: (client: Client) => Promise<T>): Promise<T | null> {
  const { client, toast } = useWorkspace.getState();
  if (!client) return null;
  try {
    return await op(client);
  } catch (err) {
    toast(`${what}: ${message(err)}`, "failed");
    return null;
  }
}

/** `map` without `key`. */
const without = <T,>(map: Record<string, T>, key: string): Record<string, T> => Object.fromEntries(Object.entries(map).filter(([k]) => k !== key));

export const useSources = create<SourcesState>()((set, get) => {
  /** Shows other highlights of a source, and counts them in the list. */
  const put = (source: string, change: (list: Highlight[]) => Highlight[]) =>
    set((s) => {
      const next = change(s.highlights[source] ?? []);
      const highlights = firstParts(next).length;
      return { highlights: { ...s.highlights, [source]: next }, list: s.list?.map((x) => (x.path === source && x.highlights !== highlights ? { ...x, highlights } : x)) ?? null };
    });

  /** Shows new highlights at once, saves them, and gives them the vault's ids; takes them away again when they could not be kept. */
  async function keep(source: string, made: readonly NewHighlight[], linked: boolean, save: (client: Client) => Promise<Highlight[]>): Promise<Highlight[] | null> {
    const ids = made.map(() => `new-${nextNew++}`);
    const group = linked && made.length > 1 ? ids[0]! : null;
    const shown = made.map(({ comment, ...h }, i): Highlight => ({ ...h, comment: comment?.trim() || null, id: ids[i]!, cardId: null, card: null, created: new Date().toISOString(), group }));
    const saving = attempt(made.length > 1 && !linked ? "The highlights were not kept" : "The highlight was not kept", save);
    ids.forEach((id, i) => coming.set(id, saving.then((all) => all?.[i] ?? null)));
    put(source, (list) => [...list, ...shown]);
    const kept = await saving;
    ids.forEach((id) => coming.delete(id));
    const saved = new Set(kept?.map((h) => h.id));
    put(source, (list) =>
      // A read meanwhile may have brought them already.
      kept && list.some((h) => h.id === ids[0])
        ? list.filter((h) => !saved.has(h.id)).flatMap((h) => (ids.includes(h.id) ? (kept[ids.indexOf(h.id)] ?? []) : h))
        : [...list.filter((h) => !ids.includes(h.id) && !saved.has(h.id)), ...(kept ?? [])],
    );
    return kept;
  }

  /** Ctrl+Z takes back the passage just highlighted. One written on or made a card since has become the person's own. */
  const made = (source: string, parts: readonly Highlight[] | null): Highlight | null => {
    const first = parts?.[0];
    if (!first) return null;
    const now = () => partsOf(get().highlights[source] ?? [], first.id)[0];
    let gone = parts;
    remember(`Highlighted “${brief(first.text, 40)}”`, {
      run: () => {
        gone = partsOf(get().highlights[source] ?? [], first.id);
        return get().remove(source, first.id, true);
      },
      fits: () => now()?.comment === first.comment && now()?.cardId === first.cardId,
      again: () => get().putBack(source, gone),
      fitsAgain: () => !now(),
    });
    return first;
  };

  return {
    list: null,
    highlights: {},
    problems: {},
    pages: null,

    async loadList() {
      const list = await attempt("The sources could not be read", (c) => c.sources());
      if (list) set({ list });
    },

    async load(source) {
      const { client } = useWorkspace.getState();
      if (!client) return;
      try {
        const list = await client.highlights(source);
        put(source, (shown) => withComing(list, shown));
        if (get().problems[source]) set((s) => ({ problems: without(s.problems, source) }));
      } catch (err) {
        // The PDF opens without them; the reader and the Highlights view say why.
        set((s) => ({ problems: { ...s.problems, [source]: message(err) }, highlights: { ...s.highlights, [source]: s.highlights[source] ?? [] } }));
      }
    },

    async loadAll() {
      const all = await attempt<SourceHighlights[]>("The highlights could not be read", (c) => c.allHighlights());
      if (!all) return;
      set((s) => ({
        list: all.map((a) => a.source),
        highlights: { ...s.highlights, ...Object.fromEntries(all.map((a) => [a.source.path, withComing(a.highlights, s.highlights[a.source.path])])) },
        problems: Object.fromEntries(all.flatMap((a) => (a.source.problem ? [[a.source.path, a.source.problem]] : []))),
      }));
    },

    async loadPages() {
      const pages = await attempt("The highlights on saved pages could not be read", (c) => c.allTextHighlights());
      if (pages) set({ pages });
    },

    async add(source, highlight) {
      return made(source, await keep(source, [highlight], false, async (c) => [await c.addHighlight(source, highlight)]));
    },

    async addParts(source, parts) {
      if (parts.length < 2) return parts[0] ? get().add(source, parts[0]) : null;
      return made(source, await keep(source, parts, true, (c) => c.addHighlights(source, [...parts], true)));
    },

    async addMany(source, highlights) {
      if (highlights.length === 0) return 0;
      const kept = await keep(source, highlights, false, (c) => c.addHighlights(source, [...highlights], false));
      if (kept) void import("./source-actions").then((m) => m.offerUncopy(source, kept));
      return kept?.length ?? 0;
    },

    async edit(source, id, edit) {
      const before = partsOf(get().highlights[source] ?? [], id);
      const root = before[0] ? rootOf(before[0]) : id;
      // A colour is the whole passage's; its comment is kept with the first part.
      put(source, (list) =>
        list.map((h) =>
          rootOf(h) !== root ? h : { ...h, ...(edit.color ? { color: edit.color } : {}), ...(edit.comment !== undefined && h.id === root ? { comment: edit.comment.trim() || null } : {}) },
        ),
      );
      const edited = await attempt("The highlight was not changed", async (c) => {
        const saved = await savedId(root);
        return saved === null ? null : c.editHighlight(source, saved, edit);
      });
      const had = new Map(before.map((h) => [h.id, h]));
      put(source, (list) =>
        list.map((h) => {
          if (edited) return h.id === edited.id ? edited : rootOf(h) === rootOf(edited) ? { ...h, color: edited.color } : h;
          const was = had.get(h.id);
          return was ? { ...h, color: was.color, comment: was.comment } : h;
        }),
      );
      return edited;
    },

    async remove(source, id, quiet = false) {
      const saved = await savedId(id);
      if (saved === null) return false;
      const all = get().highlights[source] ?? [];
      const parts = partsOf(all, saved);
      const ids = new Set(parts.map((h) => h.id));
      const root = parts[0] ? rootOf(parts[0]) : saved;
      put(source, (list) => list.filter((h) => !ids.has(h.id)));
      const done = await attempt("The highlight was not removed", async (c) => (await c.removeHighlight(source, root), true));
      if (!done) {
        const at = new Map(all.map((h, i) => [h.id, i]));
        put(source, (list) => [...list.filter((h) => !ids.has(h.id)), ...parts].sort((a, b) => (at.get(a.id) ?? Infinity) - (at.get(b.id) ?? Infinity)));
        return false;
      }
      if (!quiet && parts.length > 0)
        useWorkspace.getState().toast("Removed the highlight", {
          label: "Undo",
          run: () => get().putBack(source, parts),
          again: () => get().remove(source, root, true),
        });
      return true;
    },

    async putBack(source, highlights) {
      const { client } = useWorkspace.getState();
      if (!client) throw new Error("No vault is open");
      await client.putBackHighlights(source, [...highlights]);
      await get().load(source);
      return true;
    },

    async card(source, id) {
      // Words of a page kept from the web are dragged onto a board the same way.
      if (isPagePath(source)) return (await import("../annotations/page-marks")).markCard(source, id);
      const note = await attempt("The card was not made", async (c) => {
        const saved = await savedId(partsOf(get().highlights[source] ?? [], id).map(rootOf)[0] ?? id);
        return saved === null ? null : { root: saved, file: await c.highlightCard(source, saved, isoDay(new Date())) };
      });
      if (!note) return null;
      const { meta } = note.file;
      useWorkspace.getState().noteChanged(meta);
      put(source, (list) => list.map((h) => (rootOf(h) === note.root ? { ...h, cardId: meta.id, card: meta.path } : h)));
      return note.file;
    },

    // What is done to a whole PDF loads when it is first asked for.
    rename: async (source, title, say) => (await import("./source-actions")).renameSource(source, title, say),
    trash: async (source, say) => (await import("./source-actions")).trashSource(source, say),
    notesPage: (source, chapters) => attempt("The notes page was not made", (c) => c.sourceNotes(source, chapters, isoDay(new Date()))),
  };
});

/** The title of the source at `path`, kept up to date. */
export function useSourceTitle(path: string): string {
  return useSources((s) => sourceTitle(s.list, path));
}
