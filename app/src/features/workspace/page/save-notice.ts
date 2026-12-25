// The notice that a page or another file could not be saved: it names it,
// offers another try, and goes by itself once the file has everything, so that
// nothing says "could not be saved" of a page that is.

import { useShell } from "../../../lib/store";
import { nowAt } from "../drafts";
import { useWorkspace } from "../store";
import { notSavedWords, whereWords, type NotSaved } from "./not-saved";
import { flushOpenPage, unsavedNow } from "./open-page";

const paths = (files: readonly NotSaved[]) => files.map((file) => nowAt(file.path));

/** Says that `file` could not be saved, and why. `tries`: the app goes on trying by itself, and a person can ask it to. */
export function sayNotSaved(file: NotSaved, why: string, tries = true): void {
  watch();
  const reason = `${notSavedWords([file])}: ${why.replace(/[.\s]+$/, "")}`;
  const how = { failed: true, unsaved: paths([file]) };
  if (tries) useWorkspace.getState().toast(`${reason}. What you typed is kept, and KastenFlow tries again by itself`, { ...how, again: () => void saveNow() });
  else useWorkspace.getState().toast(reason, how);
}

/** Takes away the notices about files that are saved by now. */
function settle(): void {
  const { toasts, dismiss } = useWorkspace.getState();
  if (!toasts.some((toast) => toast.unsaved)) return;
  const left = new Set(paths(unsavedNow()));
  for (const { id, unsaved } of toasts) if (unsaved && !unsaved.some((path) => left.has(nowAt(path)))) dismiss(id);
}

/** Stops looking, while such a notice is on show. */
let unwatch: (() => void) | null = null;

/** Looks each time a file's saves stand differently, once whoever saved it is through, until no such notice is left. */
function watch(): void {
  unwatch ??= useShell.subscribe((now, was) => {
    if (now.saveStates === was.saveStates) return;
    setTimeout(() => {
      settle();
      if (useWorkspace.getState().toasts.some((toast) => toast.unsaved)) return;
      unwatch?.();
      unwatch = null;
    }, 0);
  });
}

/** Saves everything open; what cannot be saved is named, unless a notice on show names it already. */
export async function saveNow(): Promise<void> {
  const files = await flushOpenPage();
  settle();
  const said = new Set(useWorkspace.getState().toasts.flatMap((toast) => toast.unsaved ?? []));
  if (files.every((file) => said.has(nowAt(file.path)))) return;
  watch();
  useWorkspace.getState().toast(`${notSavedWords(files)}. ${whereWords(files)}`, { failed: true, again: () => void saveNow(), unsaved: paths(files) });
}
