// Gets a thing ready while the pointer rests on what opens it, when the
// keyboard reaches it, and as it is pressed. One listener for the whole
// window: whatever opens a file says which with `data-ahead` or `data-opens` (the Open
// menu's props bring both), and links in a page name theirs. Lists of rows have the
// same built in (`prefetch` in useListKeys).

import { linkParts } from "../features/workspace/links";
import { getReady } from "../features/workspace/page/get-ready";
import { pageFor } from "../features/workspace/page/open-page";
import { linkedNote } from "../features/workspace/page/page-links";
import { useWorkspace } from "../features/workspace/store";
import { createPrefetcher } from "../ui/usePrefetch";

/** The file that a press on `target` would open, if it says so. */
export function aheadOf(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const at = target.closest<HTMLElement>("[data-ahead], [data-opens], [data-wiki-link]");
  if (!at) return null;
  if (at.dataset.ahead !== undefined) {
    // A tab that kept its page has nothing to fetch.
    return at.dataset.tab && pageFor(at.dataset.ahead) ? null : at.dataset.ahead || null;
  }
  if (at.dataset.opens) return at.dataset.opens;
  // A page or board shown in place opens from its header only.
  if (at.classList.contains("kasten-embed") && !target.closest(".kasten-embed-head")) return null;
  const { target: name } = linkParts(at.dataset.wikiLink ?? "");
  if (/\.(canvas|deck)$/i.test(name)) return name;
  // Where the link stands only decides between pages of one title. The page in front is a good guess, and a wrong one costs a read.
  return (name && linkedNote(useWorkspace.getState().place.path ?? "", name)?.path) || null;
}

/** Starts watching; returns how to stop. */
export function watchAhead(ready: (path: string) => unknown = getReady): () => void {
  // What was read may be dropped at any time, so each rest asks again; what is still there is not read twice.
  const prefetcher = createPrefetcher(ready, undefined, 0);
  let on: string | null = null;
  const rest = (target: EventTarget | null) => {
    const path = aheadOf(target);
    if (path === on) return;
    on = path;
    if (path) prefetcher.rest(path);
    else prefetcher.leave();
  };
  const over = (event: PointerEvent) => {
    // A finger has no rest, and with a button down something is being dragged or marked.
    if (event.pointerType !== "touch" && event.buttons === 0) rest(event.target);
  };
  const down = (event: PointerEvent) => {
    const path = event.button === 2 ? null : aheadOf(event.target);
    if (path) prefetcher.now(path);
  };
  const focus = (event: FocusEvent) => rest(event.target);
  // Out of the window, or a view that went away under the pointer.
  const out = (event: PointerEvent) => event.relatedTarget === null && rest(null);
  document.addEventListener("pointerover", over, { capture: true, passive: true });
  document.addEventListener("pointerdown", down, { capture: true, passive: true });
  document.addEventListener("pointerout", out, { capture: true, passive: true });
  document.addEventListener("focusin", focus);
  return () => {
    prefetcher.leave();
    document.removeEventListener("pointerover", over, { capture: true });
    document.removeEventListener("pointerdown", down, { capture: true });
    document.removeEventListener("pointerout", out, { capture: true });
    document.removeEventListener("focusin", focus);
  };
}
