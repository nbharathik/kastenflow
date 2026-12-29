// Reviewing the slides that were made from a page after the page has changed. Two kinds of slides remember a page: a deck made from a talk
// page (each slide its section), and an element that is kept in step with a page (a storyboard's slides, or a section put on a slide with
// "keep in step"). Each is compared with the page as it reads now:
//
// - the page has not changed: nothing to do;
// - the page changed and the slide is as it was made: it can be updated (offered, and ticked);
// - the page changed and the slide was changed by hand too: the slide stays, unless the person picks the page's words;
// - the page has a section with no slide yet: a new slide (offered, and ticked);
// - the section of a talk is gone: its slide can be taken out (offered, not ticked);
// - the page cannot be read: said, and nothing is done.
//
// Everything the person picks is applied as one step of undo.

import { DeckEngine, pageFingerprint, pageMadeOf } from "@kasten-slides/wasm";
import type { Element, PageSource, Slide, TalkState, UpdatedTalkSlides } from "@kasten-slides/wasm";

import { picturesOf, readBody, readPart } from "../../pages/insert.ts";
import { blockNow, changedByHand, isBlock, keepOperations, updateOperations } from "../from-page/update.ts";
import { slideTitle } from "../dialogs/slide-title.ts";
import { findElement } from "../session/scope.ts";
import type { EditorSession } from "../session/session.ts";
import { type PageReader, pageReader } from "./page-reader.ts";

type Sizes = Record<string, [number, number]>;
type Operations = Parameters<EditorSession["core"]["applyBatch"]>[0];

/** How a slide stands with its page. */
export type ReviewState = TalkState | "missing";

export interface ReviewRow {
  /** Tells the row from the others: the change of a talk, or the slide and the element. */
  key: string;
  /** The slide; for a new one the slide it goes after, null when it goes before all of its page. */
  slide: string | null;
  /** The slide's place in the deck, from 1 (for a new one, of the slide it goes after), and what it is called. */
  number: number;
  title: string;
  page: string;
  section: string | null;
  state: ReviewState;
  /** The page's title now. */
  pageTitle: string | null;
  /** The slide was made without a fingerprint of its words, so whether it was changed by hand cannot be told. */
  unsure: boolean;
  /** Why a row is `missing`. */
  reason: string | null;
  /** The slide as it would be; null when it would be gone, and when only the state was asked for. */
  made: Slide | null;
  /** What applies it: the element in step with a page, or null for a slide of a talk. */
  element: string | null;
  /** The page's words as they read now (of the section, or of the whole page for a talk); empty for a page that is gone. */
  markdown: string;
  sizes: Sizes;
  /** For some blocks of a page: the element as it was looked at, and the steps that take the page's words or leave the slide as it is. */
  block?: { was: string; take: Operations; keep: Operations };
}

/** A fingerprint of the kind a storyboard writes in `made`. */
const isFingerprint = (made: string | null | undefined): made is string => typeof made === "string" && /^[0-9a-f]{16}$/.test(made);

/** Whether an element is kept in step with a page it was made from: the contents of a page, a section or some blocks, with `sync`. */
export const kept = (element: Element): boolean => element.source?.sync === true && (element.source.kind === "contents" || element.source.kind === "section" || isBlock(element));

function eachKept(slides: readonly Slide[], visit: (slide: Slide, element: Element) => void): void {
  const walk = (slide: Slide, list: readonly Element[]): void => {
    for (const element of list) {
      if (kept(element)) visit(slide, element);
      if (element.type === "group") walk(slide, element.children);
    }
  };
  for (const slide of slides) walk(slide, slide.elements);
}

const why = (error: unknown): string => (error instanceof Error ? error.message : "The page could not be read.");

/** What a review reads and draws with. */
interface Look {
  session: EditorSession;
  read: PageReader;
  sizes(markdown: string): Promise<Sizes>;
}

/** How one element stands with its page, when it needs a look; null when the page says what it was made from. */
async function rowOf({ session, read, sizes }: Look, slide: Slide, element: Element): Promise<ReviewRow | null> {
  const source = element.source as PageSource;
  const base = {
    key: `${slide.id}/${element.id}`,
    slide: slide.id,
    number: session.deck.slides.findIndex((s) => s.id === slide.id) + 1,
    title: slideTitle(slide),
    element: element.id,
    page: source.page,
    section: source.section ?? null,
    made: null,
  };
  const missing = (reason: string, pageTitle: string | null = null): ReviewRow => ({ ...base, state: "missing", markdown: "", sizes: {}, pageTitle, unsure: false, reason });
  try {
    if (isBlock(element)) {
      const now = await blockNow({ host: read }, element);
      if (!now) return missing("That page could not be found. It may have been moved or deleted.");
      if (now.state === "same") return null;
      if (now.state === "missing") return missing("Nothing on the page is like it now.", now.title || null);
      const edited = await changedByHand(session, slide.id, element);
      const block = { was: JSON.stringify(element), take: await updateOperations(session, slide.id, element.id, now, edited), keep: keepOperations(slide.id, element.id, now) };
      return { ...base, section: now.section, state: edited ? "edited" : "update", markdown: now.markdown, sizes: {}, pageTitle: now.title || null, unsure: false, reason: null, block };
    }
    const { page, markdown } = await readPart(read, source.page, source.section ?? null);
    if (source.hash === pageFingerprint(markdown)) return null;
    const sure = isFingerprint(source.made);
    const edited = sure && source.made !== pageMadeOf(element);
    return { ...base, state: edited ? "edited" : "update", markdown, sizes: await sizes(markdown), pageTitle: page.title || null, unsure: !sure, reason: null };
  } catch (error) {
    return missing(why(error));
  }
}

/** The elements kept in step with a page that differ from it. */
async function keptRows(look: Look): Promise<ReviewRow[]> {
  const jobs: { slide: Slide; element: Element }[] = [];
  eachKept(look.session.deck.slides, (slide, element) => jobs.push({ slide, element }));
  const rows: ReviewRow[] = [];
  for (const { slide, element } of jobs) {
    const row = await rowOf(look, slide, element);
    if (row) rows.push(row);
  }
  return rows;
}

/** What differs between the slides made from talk pages and those pages. */
async function talkRows({ session, read, sizes }: Look): Promise<ReviewRow[]> {
  const pages = new Set(session.deck.slides.flatMap((slide) => (slide.talk ? [slide.talk.page] : [])));
  const rows: ReviewRow[] = [];
  for (const page of pages) {
    const base = { element: null, page, unsure: false };
    try {
      const held = await readBody(read, page);
      if (!held) throw new Error("The page of these slides could not be found. It may have been deleted.");
      const pictures = await sizes(held.body);
      const { slides } = session.deck;
      for (const change of session.core.talkChanges(held.body, held.title, pictures, page)) {
        const at = slides.findIndex((s) => s.id === (change.slide ?? change.after));
        const shown = change.state === "new" ? undefined : slides[at];
        rows.push({
          ...base,
          key: change.key,
          slide: change.slide ?? change.after ?? null,
          number: at + 1,
          title: shown ? slideTitle(shown) : change.title,
          section: change.title || null,
          state: change.state,
          pageTitle: held.title || null,
          reason: null,
          made: change.made ?? null,
          markdown: held.body,
          sizes: pictures,
        });
      }
    } catch (error) {
      const at = session.deck.slides.findIndex((s) => s.talk?.page === page);
      const slide = session.deck.slides[at];
      rows.push({ ...base, key: `missing:${page}`, slide: slide?.id ?? null, number: at + 1, title: slide ? slideTitle(slide) : page, section: null, state: "missing", pageTitle: null, reason: why(error), made: null, markdown: "", sizes: {} });
    }
  }
  return rows;
}

/** Gives the rows of elements in step with a page the slide as it would be, made in a copy of the deck. */
function drawn(session: EditorSession, rows: readonly ReviewRow[]): ReviewRow[] {
  if (!rows.some((row) => row.element !== null && row.state !== "missing")) return [...rows];
  const copy = DeckEngine.open(session.core.save());
  try {
    return rows.map((row) => {
      if (row.element === null || row.slide === null || row.state === "missing") return row;
      if (row.block && row.block.take.length === 0) return row;
      copy.applyBatch(row.block?.take ?? [["update_page_contents", { slide: row.slide, id: row.element, markdown: row.markdown, sizes: row.sizes }]]);
      const made = copy.deck.slides.find((s) => s.id === row.slide) ?? null;
      copy.undo();
      return { ...row, made };
    });
  } finally {
    copy.dispose();
  }
}

/** Whether any slide remembers a page: without one there is nothing to read. */
export function hasSources(session: EditorSession): boolean {
  let found = session.deck.slides.some((slide) => slide.talk != null);
  if (!found) eachKept(session.deck.slides, () => (found = true));
  return found;
}

/** What reads each page once, with the pages' own ids, and the sizes of the pictures in it when they are drawn. */
function lookAt(session: EditorSession, pictures: boolean): Look {
  const ids = new Map<string, string>();
  for (const { talk } of session.deck.slides) if (talk?.id) ids.set(talk.page, talk.id);
  eachKept(session.deck.slides, (_, { source }) => source?.id && ids.set(source.page, source.id));
  return { session, read: pageReader(session, ids), sizes: async (markdown) => (pictures ? picturesOf(session.host, markdown) : {}) };
}

/** How one element of a slide stands with its page, when it needs a look. */
export async function reviewElement(session: EditorSession, slideId: string, element: Element): Promise<ReviewRow | null> {
  const slide = session.deck.slides.find((one) => one.id === slideId);
  return slide ? rowOf(lookAt(session, true), slide, element) : null;
}

/** The slides that need a look, in the order of the deck. Nothing is changed. `pictures` leaves out the slides as they would be when false. */
export async function reviewSources(session: EditorSession, { pictures = true }: { pictures?: boolean } = {}): Promise<ReviewRow[]> {
  const look = lookAt(session, pictures);
  const rows = [...(await talkRows(look)), ...(await keptRows(look))];
  // A new slide goes after the one it follows, the others where they stand.
  const place = (row: ReviewRow): number => row.number + (row.state === "new" ? 0.5 : 0);
  rows.sort((a, b) => place(a) - place(b));
  return pictures ? drawn(session, rows) : rows;
}

/** The rows ticked at first: what replaces nothing a person wrote. */
export const offered = (rows: readonly ReviewRow[]): Set<string> => new Set(rows.filter((row) => row.state === "update" || row.state === "new").map((row) => row.key));

/** Whether an update would show nothing new: what changed on the page is not on the slide, such as words that were left for the speaker. */
export function saysTheSame(row: ReviewRow, now: Slide | null): boolean {
  if (row.element === null || !now || !row.made) return false;
  const [before, after] = [now, row.made].map((slide) => findElement(slide.elements, row.element!));
  return Boolean(before && after) && pageMadeOf(before!) === pageMadeOf(after!);
}

/** Whether leaving a row unticked is an answer that is remembered: the slide stays as it is until the page changes again. */
export const staysWhenLeft = (row: ReviewRow): boolean => row.state === "edited" || row.state === "gone";

/** What a review came to, for the message. */
export interface Reviewed {
  updated: number;
  /** Slides changed by hand that now say what the page says. */
  replaced: number;
  added: number;
  removed: number;
  kept: number;
}

/**
 * Applies the rows the person took as one step of undo. A slide that was changed on both sides, or whose section is gone, and was not taken stays
 * and is not offered again until its page changes again; any other row that was not taken is left, and stays offered. A slide changed since the
 * review is left alone. Rows that are missing are never touched.
 */
export function applyReview(session: EditorSession, rows: readonly ReviewRow[], taken: ReadonlySet<string>): Reviewed {
  const done: Reviewed = { updated: 0, replaced: 0, added: 0, removed: 0, kept: 0 };
  const operations: Operations = [];
  const talks = rows.filter((row) => row.element === null && row.state !== "missing");
  // A slide the talk makes again or takes out has no use for an update of an element on it.
  const remade = new Set(talks.filter((row) => row.state !== "new" && taken.has(row.key)).map((row) => row.slide));
  for (const row of rows) {
    const { slide, element: id, markdown, sizes } = row;
    if (id === null || slide === null || row.state === "missing" || remade.has(slide)) continue;
    if (row.block) {
      const { was, take, keep } = row.block;
      const on = taken.has(row.key);
      const steps = on ? take : row.state === "edited" ? keep : [];
      const holder = session.deck.slides.find((one) => one.id === slide);
      if (steps.length === 0 || !holder || JSON.stringify(findElement(holder.elements, id)) !== was) continue;
      operations.push(...steps);
      done[!on ? "kept" : row.state === "edited" ? "replaced" : "updated"] += 1;
      continue;
    }
    const input = { slide, id, markdown, ...(row.pageTitle ? { title: row.pageTitle } : {}), sizes };
    if (row.state === "update") {
      if (!taken.has(row.key)) continue;
      operations.push(["update_page_contents", { ...input, keepEdits: true }]);
      done.updated += 1;
    } else if (taken.has(row.key)) {
      operations.push(["update_page_contents", input]);
      done.replaced += 1;
    } else {
      operations.push(["acknowledge_source", { slide, id, markdown }]);
      done.kept += 1;
    }
  }
  const from = operations.length;
  for (const page of new Set(talks.map((row) => row.page))) {
    const of = talks.filter((row) => row.page === page);
    const [first] = of;
    const keys = of.filter((row) => taken.has(row.key)).map((row) => row.key);
    const keep = of.filter((row) => staysWhenLeft(row) && !taken.has(row.key)).map((row) => row.key);
    if (first && keys.length + keep.length > 0) operations.push(["update_talk_slides", { markdown: first.markdown, title: first.pageTitle ?? "", page, keys, keep, sizes: first.sizes }]);
  }
  if (operations.length === 0) return done;
  const applied = session.run(() => session.core.applyBatch(operations));
  const byHand = new Set(talks.filter((row) => row.state === "edited").map((row) => row.slide));
  for (const { output } of applied?.slice(from) ?? []) {
    const made = output as UpdatedTalkSlides;
    const replaced = made.updated.filter((id) => byHand.has(id)).length;
    done.updated += made.updated.length - replaced;
    done.replaced += replaced;
    done.added += made.added.length;
    done.removed += made.removed.length;
    done.kept += made.kept.length;
  }
  return done;
}

/** What the person is told after a review. */
export function reviewedText({ updated, kept: held, replaced, added, removed }: Reviewed): string {
  const parts: string[] = [];
  if (updated > 0) parts.push(updated === 1 ? "Updated 1 slide from its page." : `Updated ${updated} slides from their pages.`);
  if (replaced > 0) parts.push(replaced === 1 ? "Replaced 1 slide you had changed." : `Replaced ${replaced} slides you had changed.`);
  if (added > 0) parts.push(added === 1 ? "Added 1 slide." : `Added ${added} slides.`);
  if (removed > 0) parts.push(removed === 1 ? "Took out 1 slide." : `Took out ${removed} slides.`);
  if (held > 0) parts.push(held === 1 ? "Kept 1 slide as you had it." : `Kept ${held} slides as you had them.`);
  return parts.length > 0 ? parts.join(" ") : "Nothing was changed.";
}
