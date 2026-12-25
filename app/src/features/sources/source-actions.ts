// What is done to a whole PDF: another title, the trash, and taking back
// highlights that were copied in. The open tabs, the place it was left at and
// the lists follow. Loaded when first asked for.

import { undoMany } from "../workspace/undo-many";
import { inTrash, type Say } from "../workspace/undo";
import { NoLongerFits } from "../workspace/take-back";
import { usePeek } from "../peek/store";
import { reloadOpenPage } from "../workspace/page/open-page";
import { saveRecent } from "../workspace/recent";
import { keep } from "../workspace/vault-window";
import { derive } from "../workspace/store-layout";
import { useWorkspace } from "../workspace/store";
import * as tabs from "../workspace/tabs";
import type { Highlight } from "../../lib/vault/types";
import { movePlace } from "./reader/reading-place";
import { firstParts, sourceTitle, useSources } from "./store";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

const said = (say?: Say): Say => say ?? useWorkspace.getState().toast;

/** What the window holds for `source`, under its new path; or, with none, gone. */
function follow(source: string, to: string | null): void {
  useSources.setState((s) => {
    const moved = <T,>(map: Record<string, T>) => Object.fromEntries(Object.entries(map).flatMap(([path, value]) => (path !== source ? [[path, value]] : to ? [[to, value]] : [])));
    return { highlights: moved(s.highlights), problems: moved(s.problems) };
  });
}

/** Closes what shows `source`: its tabs, also in what they can go back to, and the page beside. */
export function closeTabs(source: string): void {
  const window = useWorkspace.getState();
  const layout = tabs.forgetPath(window.layout, source);
  const recent = window.recent.filter((path) => path !== source);
  saveRecent(recent);
  useWorkspace.setState({ ...derive(layout), recent });
  keep({ layout, stack: window.stack, stackOpen: window.stackOpen });
  if (usePeek.getState().peek?.path === source) usePeek.getState().close();
}

export async function renameSource(source: string, title: string, say?: Say): Promise<string | null> {
  const { client } = useWorkspace.getState();
  if (!client) return null;
  const was = sourceTitle(useSources.getState().list, source);
  try {
    const renamed = await client.renameSource(source, title);
    if (renamed.path !== source) {
      follow(source, renamed.path);
      movePlace(source, renamed.path);
      const window = useWorkspace.getState();
      const recent = window.recent.map((path) => (path === source ? renamed.path : path));
      saveRecent(recent);
      useWorkspace.setState({ recent });
      window.followMoves(new Map([[source, renamed.path]]));
    }
    useSources.setState((s) => ({ list: s.list?.map((x) => (x.path === source ? { ...x, path: renamed.path, title: renamed.title } : x)) ?? null }));
    // Open pages whose links were rewritten show the new text.
    for (const path of renamed.relinked) reloadOpenPage(path);
    await Promise.all([useSources.getState().loadAll(), useWorkspace.getState().refresh()]);
    if (renamed.title !== was || renamed.path !== source)
      said(say)(`Renamed “${was}” to “${renamed.title}”`, {
        label: "Undo",
        run: (say) => renameSource(renamed.path, was, say),
        fits: () => useSources.getState().list?.some((s) => s.path === renamed.path && s.title === renamed.title) ?? true,
      });
    return renamed.path;
  } catch (err) {
    said(say)(`The PDF was not renamed: ${message(err)}`, "failed");
    return null;
  }
}

export async function trashSource(source: string, say?: Say): Promise<boolean> {
  const { client } = useWorkspace.getState();
  if (!client) return false;
  const title = sourceTitle(useSources.getState().list, source);
  try {
    const trashed = await client.trashSource(source);
    closeTabs(source);
    follow(source, null);
    useSources.setState((s) => ({ list: s.list?.filter((x) => x.path !== source) ?? null }));
    said(say)(`Moved “${title}” to the trash`, {
      label: "Undo",
      run: (say) => restoreSource(trashed, say),
      fits: () => inTrash(trashed),
      again: (say) => trashSource(source, say),
      fitsAgain: () => useSources.getState().list?.some((s) => s.path === source) ?? false,
    });
    return true;
  } catch (err) {
    said(say)(`“${title}” was not moved to the trash: ${message(err)}`, "failed");
    return false;
  }
}

/** Puts a PDF back from the trash, with its highlights. */
export async function restoreSource(trashed: string, say?: Say): Promise<boolean> {
  const { client } = useWorkspace.getState();
  if (!client) return false;
  try {
    const path = await client.restoreSource(trashed);
    await useSources.getState().loadAll();
    said(say)(`Restored “${sourceTitle(useSources.getState().list, path)}”`, { label: "Open", run: () => useWorkspace.getState().go({ view: "highlights", path }) });
    return true;
  } catch (err) {
    said(say)(`The PDF was not restored: ${message(err)}`, "failed");
    return false;
  }
}

/** Says how many marks were copied in, with an Undo that takes them away again. */
export function offerUncopy(source: string, kept: readonly Highlight[]): void {
  const { toast } = useWorkspace.getState();
  const marks = firstParts(kept);
  toast(`Copied ${marks.length} ${marks.length === 1 ? "mark" : "marks"}`, {
    label: "Undo",
    run: undoMany(marks, {
      name: (h) => h.text.slice(0, 40),
      back: async (h) => {
        const { client } = useWorkspace.getState();
        if (!client) return false;
        const now = useSources.getState().highlights[source]?.find((x) => x.id === h.id);
        // One written on or made a card since has become the person's own.
        if (!now || now.comment !== h.comment || now.cardId !== h.cardId) throw new NoLongerFits("It changed since");
        await client.removeHighlight(source, h.id);
        return true;
      },
      did: "taken away",
      gone: "was changed since",
      then: () => useSources.getState().load(source),
    }),
  });
}
