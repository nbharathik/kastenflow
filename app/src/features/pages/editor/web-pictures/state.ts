// What a page's web pictures are doing: shown for now, being fetched, or why
// one could not be. Kept by editor and forgotten when another page is loaded
// into it. Only a person's click fetches one, and only the page it was
// clicked on changes.

import type { EditorView } from "@milkdown/kit/prose/view";

import { say } from "../../../../lib/say";
import type { WebPictures } from "../files";
import { PICTURES, webAddress } from "./address";

/** Fetched at the same time: more would hold many large pictures in memory at once. */
const AT_ONCE = 3;

export interface PageWebPictures {
  /** Stands for the page loaded now: work begun for an older one stops. */
  page: object;
  /** Shown until the page is closed: the picture and the address the window has it at. */
  shown: Map<string, { url: string; file: File }>;
  busy: Set<string>;
  /** Why a picture could not be had, by its address. */
  failed: Map<string, string>;
  /** How far "Keep all" is, told on the box of the picture `at`. */
  run: { at: string; done: number; total: number } | null;
  /** The boxes on the page, which are drawn again as these change; an embedded page's are not among them. */
  boxes: Set<{ readonly address: string; draw(): void }>;
}

const all = new WeakMap<EditorView, PageWebPictures>();

const fresh = (boxes: PageWebPictures["boxes"] = new Set()): PageWebPictures => ({ page: {}, shown: new Map(), busy: new Set(), failed: new Map(), run: null, boxes });

export function webPicturesOf(view: EditorView): PageWebPictures {
  const now = all.get(view) ?? fresh();
  all.set(view, now);
  return now;
}

/** Forgets what was fetched for the page: it is closed, or another one was loaded in its place. */
export function forgetWebPictures(view: EditorView): void {
  const old = all.get(view);
  if (!old) return;
  for (const { url } of old.shown.values()) URL.revokeObjectURL(url);
  // What still runs for the old page holds the old state, and finds that it is no longer the page's.
  all.set(view, fresh(old.boxes));
  redraw(view);
}

const pending = new WeakSet<EditorView>();

/** Draws the page's boxes again, once for all that changed in this turn. */
export function redraw(view: EditorView): void {
  if (pending.has(view)) return;
  pending.add(view);
  queueMicrotask(() => {
    pending.delete(view);
    if (!view.isDestroyed) for (const box of [...webPicturesOf(view).boxes]) box.draw();
  });
}

/** How many pictures of the page are still on the web. */
export const countOnWeb = (view: EditorView): number => new Set([...webPicturesOf(view).boxes].map((box) => box.address)).size;

const reasonOf = (err: unknown) => (err instanceof Error ? err.message : String(err)) || "The picture could not be loaded";
const stillOpen = (view: EditorView, now: PageWebPictures) => !view.isDestroyed && webPicturesOf(view) === now;

/** Shows the picture until the page is closed; nothing is written. */
export async function showOnce(view: EditorView, web: WebPictures, address: string): Promise<void> {
  const now = webPicturesOf(view);
  if (now.busy.has(address) || now.shown.has(address)) return;
  now.busy.add(address);
  now.failed.delete(address);
  redraw(view);
  try {
    const file = await web.fetch(address);
    if (!stillOpen(view, now)) return;
    now.shown.set(address, { url: URL.createObjectURL(file), file });
    say("Picture shown");
  } catch (err) {
    now.failed.set(address, reasonOf(err));
    say(reasonOf(err), { now: true });
  } finally {
    now.busy.delete(address);
    if (stillOpen(view, now)) redraw(view);
  }
}

/** The window could not draw what was fetched. */
export function notDrawn(view: EditorView, address: string): void {
  const now = webPicturesOf(view);
  const held = now.shown.get(address);
  if (!held) return;
  URL.revokeObjectURL(held.url);
  now.shown.delete(address);
  now.failed.set(address, "The picture is damaged and cannot be shown");
  redraw(view);
}

/** Makes the page's pictures at `paths` (by their web address) link to the kept files. All at once, so one undo takes it back. */
function relink(view: EditorView, web: WebPictures, paths: ReadonlyMap<string, string>): void {
  const tr = view.state.tr;
  view.state.doc.descendants((node, pos) => {
    if (!PICTURES.has(node.type.name)) return;
    const path = paths.get(webAddress(node.attrs.src) ?? "");
    // Only the address: the description, the caption and the size are the person's.
    if (path !== undefined) tr.setNodeAttribute(pos, "src", web.link(path));
  });
  if (tr.docChanged) view.dispatch(tr);
}

/**
 * Keeps the pictures at `addresses` with the vault and links the page to them
 * once all are there. One that fails stays as it is. If the page is closed or
 * loaded again meanwhile, nothing more is fetched and no page is changed.
 */
export async function keepPictures(view: EditorView, web: WebPictures, addresses: readonly string[]): Promise<void> {
  const now = webPicturesOf(view);
  const todo = addresses.filter((address) => !now.busy.has(address));
  if (todo.length === 0 || !view.editable) return;
  const several = todo.length > 1;
  const run = several && !now.run ? { at: todo[0]!, done: 0, total: todo.length } : null;
  if (run) now.run = run;
  for (const address of todo) {
    now.busy.add(address);
    now.failed.delete(address);
  }
  redraw(view);

  const paths = new Map<string, string>();
  const queue = [...todo];
  const work = async () => {
    for (let address = queue.shift(); address !== undefined && stillOpen(view, now); address = queue.shift()) {
      try {
        const file = now.shown.get(address)?.file ?? (await web.fetch(address));
        if (!stillOpen(view, now)) return;
        paths.set(address, await web.keep(file));
      } catch (err) {
        now.failed.set(address, reasonOf(err));
      }
      if (run) run.done++;
      if (stillOpen(view, now)) redraw(view);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));

  if (!stillOpen(view, now) || !view.editable) {
    web.tell(`The page was closed before its ${several ? "pictures were" : "picture was"} kept. Open it to try again`, true);
    return;
  }
  for (const address of todo) now.busy.delete(address);
  if (run) now.run = null;
  relink(view, web, paths);
  redraw(view);
  const missed = todo.length - paths.size;
  if (several) web.tell(...summary(paths.size, missed));
  else if (missed === 0) say("Picture kept in your notes");
  else say(now.failed.get(todo[0]!) ?? "The picture could not be loaded", { now: true });
}

const pictures = (n: number) => `${n} ${n === 1 ? "picture" : "pictures"}`;

function summary(kept: number, missed: number): [text: string, failed: boolean] {
  if (missed === 0) return [`Kept ${pictures(kept)}`, false];
  if (kept === 0) return [`None of the ${pictures(missed)} could be loaded`, true];
  return [`Kept ${pictures(kept)}, ${missed} could not be loaded`, false];
}
