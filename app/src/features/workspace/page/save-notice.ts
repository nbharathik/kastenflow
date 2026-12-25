// The notice that a page or another file could not be saved: it names it,
// offers another try, and goes by itself once the file has everything, so that
// nothing says "could not be saved" of a page that is.

import { nowAt } from "../drafts";
import { useWorkspace } from "../store";
import { notSavedWords, whereWords, type NotSaved } from "./not-saved";
import { flushOpenPage, unsavedNow } from "./open-page";

const paths = (files: readonly NotSaved[]) => files.map((file) => nowAt(file.path));

/** Says that `file` could not be saved, and why; the app goes on trying by itself. */
export function sayNotSaved(file: NotSaved, why: string): void {
  useWorkspace.getState().toast(`${notSavedWords([file])}: ${why.replace(/[.\s]+$/, "")}. What you typed is kept, and KastenFlow tries again by itself`, {
    failed: true,
    again: () => void saveNow(),
    unsaved: paths([file]),
  });
}

/** Takes away the notices about files that are saved by now. */
function settle(): void {
  const { toasts, dismiss } = useWorkspace.getState();
  if (!toasts.some((toast) => toast.unsaved)) return;
  const left = new Set(paths(unsavedNow()));
  for (const { id, unsaved } of toasts) if (unsaved && !unsaved.some((path) => left.has(nowAt(path)))) dismiss(id);
}

/** The same, once whoever just saved is through with it. */
export const settleNotSaved = (): void => void setTimeout(settle, 0);

/** Saves everything open; what cannot be saved is named, unless a notice on show names it already. */
export async function saveNow(): Promise<void> {
  const files = await flushOpenPage();
  settle();
  const said = new Set(useWorkspace.getState().toasts.flatMap((toast) => toast.unsaved ?? []));
  if (files.every((file) => said.has(nowAt(file.path)))) return;
  useWorkspace.getState().toast(`${notSavedWords(files)}. ${whereWords(files)}`, { failed: true, again: () => void saveNow(), unsaved: paths(files) });
}
