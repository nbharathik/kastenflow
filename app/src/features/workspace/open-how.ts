// Where a plain click on a link, a sub-page or a row of the sidebar opens. In
// order: the place it is clicked in (a peek or the side stack keeps its own),
// then "Always open in" of the page it goes to or of what that page is in
// (opens-in.ts), then the `opens` key of the page the link is in, then
// Settings. Clicks with keys keep their own ways (`howFrom`).

import { usePeek } from "../peek/store";
import { isOpens, type Opens } from "./opens";
import { isProjectPage, opensChoice, ownOpens } from "./opens-in";
import { pageFor } from "./page/open-page";
import { usePageLayouts } from "./page/page-layout";
import { usePrefs } from "./prefs";
import { useWorkspace } from "./store";
import { howFrom, howFromName, howFromView, type OpenHow } from "./store-layout";
import { noteAt } from "./tree";

/** The way a plain click opens, from what asks, in order: `context` (a
 * peek or the stack asking for its own way; `here` is no ask), what the page
 * it goes to is told (`target`), the `opens` of the page the link is in, the
 * default. */
export function opensPrecedence(context: OpenHow | undefined, own: Opens | null | undefined, preferred: Opens, target?: Opens | null): OpenHow {
  if (context && context !== "here") return context;
  return howFromName(target ?? own ?? preferred);
}

/** The `opens` key of the page at `path`, when it says one: of the open page as it is now, else as the list has it. */
export function pageOpens(path: string | undefined): Opens | null {
  if (!path) return null;
  const session = pageFor(path);
  const layout = session && usePageLayouts.getState().of.get(session);
  if (layout) return isOpens(layout.opens) ? layout.opens : null;
  return ownOpens(noteAt(useWorkspace.getState().notes, path));
}

/** Where a plain click opens a link or sub-page in the page at `from`, going to the page at `to`. */
export function linkOpens(from?: string, context?: OpenHow, to?: string): OpenHow {
  return opensPrecedence(context, pageOpens(from), usePrefs.getState().pageLinksOpen, to ? toldOf(to) : null);
}

/** What the page at `to` is told, itself or by what it is in. A project's own page opens in full. */
function toldOf(to: string): Opens | null {
  const { notes } = useWorkspace.getState();
  return opensChoice(notes, to)?.opens ?? (isProjectPage(notes, to) ? "here" : null);
}

/** As `howFrom`, for a link or sub-page in the page at `from` that goes to
 * `to`: a plain click follows "Always open in", the page's `opens` or Settings, a
 * click with a key means what the key says. */
export function howFromPage(event: Parameters<typeof howFrom>[0], from?: string, to?: string): OpenHow {
  const how = howFrom(event);
  return how === "here" ? linkOpens(from, undefined, to) : how;
}

/** As `howFromPage`, for a row of the sidebar: Settings may say something else for it than for links. */
export function howFromSidebar(event: Parameters<typeof howFrom>[0], to?: string): OpenHow {
  const how = howFrom(event);
  const { sidebarOpens, pageLinksOpen } = usePrefs.getState();
  return how === "here" ? opensPrecedence(undefined, null, sidebarOpens ?? pageLinksOpen, to ? toldOf(to) : null) : how;
}

/** Opens a page picked in a view of many that has a way of its own (`own`, null for none). */
export function openFromView(path: string, event: Parameters<typeof howFrom>[0], own: Opens | null): void {
  const { notes, openPath } = useWorkspace.getState();
  const how = howFromView(event);
  // Beside what is open there, and by what the page is told, before the view's own way.
  const plain = how === "peek" && own && !usePeek.getState().peek && opensChoice(notes, path) === null && !isProjectPage(notes, path);
  openPath(path, plain ? (own === "here" ? "full" : own) : how);
}
