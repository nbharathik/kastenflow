// Putting picked pages in a view (PutInView.tsx): in place of the links picked
// in a page, at the end of the open page, in another page, or in a new one.
// One notice says it, with one Undo. The picked pages are never written to.

import type { NoteMeta } from "../../lib/vault/types";
import type { PageHistory } from "../pages/editor/page-history";
import { targetKey, type PagesKind } from "../pages-view/form";
import { appendView, insertView, linksTo, refusal } from "../pages-view/place";
import { titleOf } from "../workspace/names";
import { pageHistory, pageInsert } from "../workspace/page/open-page";
import { howFromName, useWorkspace } from "../workspace/store";
import { currentTab } from "../workspace/tabs";
import { NoLongerFits } from "../workspace/take-back";
import { noteAt } from "../workspace/tree";
import type { UndoAction } from "../workspace/undo";
import type { PutPlaceValue } from "./put-place";

export interface NewView {
  kind: PagesKind;
  /** Only its heading; "" for none. */
  name: string;
  /** The picked pages, in the order shown. */
  rows: readonly NoteMeta[];
}

const NAMES: Record<PagesKind, string> = { list: "a list", table: "a table", gallery: "a gallery", kanban: "a board" };
const ITSELF = "A page cannot stand in a view in itself.";
const settingsOf = (name: string) => (name ? { settings: { name } } : {});
const said = (count: number, kind: PagesKind) => `Put ${count === 1 ? "1 page" : `${count.toLocaleString()} pages`} in ${NAMES[kind]}`;
const refuse = (why: string): false => {
  useWorkspace.getState().toast(why, "failed");
  return false;
};

/** The page in front of the focused pane, when a view can go in it. */
export function openPagePath(): string | null {
  const { layout, notes } = useWorkspace.getState();
  const { place } = currentTab(layout);
  return place.view === "page" && place.path && noteAt(notes, place.path) ? place.path : null;
}

/** The pages to put in the view, each once, without the page it stands in. */
function others(rows: readonly NoteMeta[], page: string | null): NoteMeta[] {
  return [...new Map(rows.map((note) => [note.path, note])).values()].filter((note) => note.path !== page);
}

/** Takes the view out of an open page again: the last step of its own undo, while it is still the last. */
function backIn(path: string | null, history: PageHistory | null): UndoAction | null {
  if (!path || !history) return null;
  const after = history.mark();
  const fits = () => pageHistory(path) === history && !history.newer("undo", after) && !history.newer("redo", after);
  return {
    fits,
    run: () => {
      if (!fits()) throw new NoLongerFits("The page changed since");
      return history.go("undo");
    },
  };
}

function tell(view: { count: number; kind: PagesKind; into?: string; open?: () => void }, back: UndoAction | null): true {
  const { toast } = useWorkspace.getState();
  const text = `${said(view.count, view.kind)}${view.into ? ` in “${view.into}”` : ""}`;
  toast(text, { ...(back ? { action: { label: "Undo" as const, ...back } } : {}), ...(view.open ? { open: view.open } : {}) });
  return true;
}

/** Puts the links picked in a page in a view there, in their place. False when it was refused, which is told. */
export async function putInOpenPage({ kind, name, rows, place }: NewView & { place: PutPlaceValue }): Promise<boolean> {
  const { view, path } = place;
  const pages = others(rows, path);
  if (pages.length === 0) return refuse(ITSELF);
  // As they are written, so that a heading or a name of their own goes along.
  const wanted = new Set(pages.map((note) => note.path));
  const written = new Map<string, string>();
  const replace: { from: number; to: number }[] = [];
  for (const line of place.lines()) {
    const page = place.pageOf(line);
    if (page === null || !wanted.has(page)) continue;
    if (!written.has(page)) written.set(page, line.value);
    // The same page again, with words of its own: that line stays.
    else if (line.words && targetKey(written.get(page)!) !== targetKey(line.value)) continue;
    replace.push({ from: line.from, to: line.to });
  }
  const links = [...written.values()];
  if (links.length === 0) return refuse("The links changed meanwhile. Pick them again.");
  const why = await insertView(view, { kind, links, ...settingsOf(name), replace }, path);
  if (why) return refuse(why);
  view.dispatch(view.state.tr.scrollIntoView());
  view.focus();
  return tell({ count: links.length, kind }, backIn(path, path === null ? null : pageHistory(path)));
}

/** Shows the view just put at the end of an open page. */
function showLast(page: string): void {
  requestAnimationFrame(() => {
    // The page in front, not one drawn behind another tab.
    const views = [...document.querySelectorAll<HTMLElement>(".kasten-page-editor .kasten-pages-view.ProseMirror-selectednode")].filter((el) => el.offsetParent !== null);
    if (pageInsert(page)) views.at(-1)?.scrollIntoView({ block: "nearest" });
  });
}

/** Puts pages in a view at the end of the page at `page`, open or not. False when it was refused, which is told. */
export async function putInOther({ kind, name, rows, page }: NewView & { page: string }): Promise<boolean> {
  const { client, notes } = useWorkspace.getState();
  const into = noteAt(notes, page);
  if (!client || !into) return refuse("That page is gone.");
  const pages = others(rows, page);
  if (pages.length === 0) return refuse(ITSELF);
  const request = { kind, links: linksTo(page, pages), ...settingsOf(name) };
  const why = refusal(page);
  if (why) return refuse(why);
  const inFront = openPagePath() === page;
  const away = inFront ? {} : { into: titleOf(into), open: () => useWorkspace.getState().openPath(page, howFromName("here")) };
  if (pageInsert(page)) {
    const why = await insertView(page, request);
    if (why) return refuse(why);
    if (inFront) showLast(page);
    return tell({ count: pages.length, kind, ...away }, backIn(page, pageHistory(page)));
  }
  return tell({ count: pages.length, kind, ...away }, await appendView(client, page, request));
}

/** Makes a page with the view in it, and opens it. */
export async function newPageWith({ kind, name, rows }: NewView): Promise<boolean> {
  const { create, openPath, trash } = useWorkspace.getState();
  const made = await create({ kind: "page", title: name || "Untitled", project: null }, false);
  if (!made) return false;
  const { path } = made.meta;
  const { client } = useWorkspace.getState();
  const pages = others(rows, null);
  try {
    // Its name is the page's title already.
    await appendView(client!, path, { kind, links: linksTo(path, pages) });
  } catch (err) {
    await trash(path, true);
    throw err;
  }
  openPath(path, howFromName("here"));
  return tell({ count: pages.length, kind }, { run: async () => (await useWorkspace.getState().trash(path, true)) !== null });
}
