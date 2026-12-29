// What is said when something typed could not be written to its file, by
// whatever had to wait for it: an update, a vault switch, a page moved or
// changed from elsewhere. It names the file, so the person knows where to look.

/** A file whose last edits are not in it. */
export interface NotSaved {
  path: string;
  title: string;
  /** It is not open any more: its words are on this computer only. */
  closed?: boolean;
}

/** “Plan” could not be saved; “Plan” and 2 more could not be saved. */
export function notSavedWords(files: readonly NotSaved[]): string {
  const called = (file: NotSaved | undefined) => `“${file?.title.trim() || "Untitled"}”`;
  if (files.length < 2) return `${called(files[0])} could not be saved`;
  if (files.length === 2) return `${called(files[0])} and ${called(files[1])} could not be saved`;
  return `${called(files[0])} and ${files.length - 1} more could not be saved`;
}

/** Where their words are; the end of a sentence. A tab is named only while there is one. */
export function whereWords(files: readonly NotSaved[]): string {
  if (files.some((file) => file.closed)) return `What you typed is kept on this computer: open ${files.length > 1 ? "them" : "it"} again to go on`;
  return `What you typed is still in ${files.length > 1 ? "their tabs" : "its tab"}`;
}

/** Thrown before a change that would have gone ahead without a file's last words, so that the change is not made. */
export class NotSavedError extends Error {
  constructor(readonly files: readonly NotSaved[]) {
    super(`${notSavedWords(files)}, so nothing else was done. ${whereWords(files)}.`);
    this.name = "NotSavedError";
  }
}
