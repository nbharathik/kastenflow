// What the dialog and the list say about published pages, in plain words.
// Pure: no window, no network.

import type { LeftOut, LeftOutWhy, PublishedItem, PublishedNow, PublishedPage, PublishKind } from "./types";

export type PageChange = "new" | "changed" | "same";

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const samePage = (a: Pick<PublishedPage, "id" | "path">, b: Pick<PublishedPage, "id" | "path">) => (a.id && b.id ? a.id === b.id : a.path === b.path);

/** Whether what is inside it is on the web too. */
export const wentWhole = (item: PublishedItem): boolean => item.kind === "project" || item.subpages;

/** What something goes out as. A project goes whole or as its page alone; what went out as a page stays one, so that the pages it holds since do not go along by themselves. */
export const goesAs = (kind: PublishKind, whole: boolean): PublishKind => (kind === "project" && !whole ? "page" : kind);

/** What going out again would do to one page. */
export function changeOf(page: PublishedPage, item: PublishedItem | undefined): PageChange {
  const was = item?.pages.find((p) => samePage(p, page));
  if (!was) return "new";
  return was.mark === page.mark && was.slug === page.slug && was.title === page.title ? "same" : "changed";
}

/** The pages that are on the web and would not be after this. */
export const goingAway = (pages: readonly PublishedPage[], item: PublishedItem | undefined): PublishedPage[] => (item?.pages ?? []).filter((was) => !pages.some((page) => samePage(page, was)));

/** Whether other pictures would go out than the ones that are on the web, also ones that changed under the same name. */
export function otherPictures(pictures: readonly { file: string }[], item: PublishedItem): boolean {
  const now = new Set(pictures.map((p) => p.file.split("/").pop()!));
  return now.size !== item.pictures.length || item.pictures.some((name) => !now.has(name));
}

/** What changed in the vault since an item went out: "" when nothing did. */
export function sinceWords(item: PublishedNow): string {
  if (item.missing) return item.kind === "deck" ? "The deck is not in the vault any more" : "The page is not in the vault any more";
  if (item.locked) return "Locked since";
  if (item.kind === "deck") return item.changed > 0 ? "Slides changed" : "";
  if (item.pages.length === 1 && item.added === 0 && item.gone === 0) return item.changed > 0 ? "Changed since" : "";
  return [item.changed > 0 && `${plural(item.changed, "page")} changed`, item.added > 0 && `${item.added} new`, item.gone > 0 && `${item.gone} taken out`].filter(Boolean).join(", ");
}

/** Whether there is something to send again. What is missing or locked can only be taken back. */
export const canUpdate = (item: PublishedNow): boolean => !item.missing && !item.locked && item.changed + item.added + item.gone > 0;

const WHY: Record<LeftOutWhy, string> = {
  locked: "Locked",
  skipped: "You left it out",
  journal: "A journal day",
  file: "Not a page",
  project: "A project of its own",
  unreadable: "Could not be read",
};

export const whyWords = (left: LeftOut): string => WHY[left.why];

/** What stays behind after a page is taken back, said before it goes out and before it goes away. */
export const PUBLIC_WORDS = "Anything you publish can also be read in this public repository, and in copies others make of it. Earlier versions may still be opened on GitHub after you take a page back. To be sure, delete the repository.";
export const PRIVATE_WORDS = "The repository stays private. Only its pages are on the web.";

export const takenBackWords = (publicly: boolean): string =>
  publicly
    ? "Its link stops working in a few minutes. The repository is public, so copies that others made stay with them. Earlier versions may still be opened on GitHub. To be sure, delete the repository."
    : "Its link stops working in a few minutes. Search engines and people who saved the page may keep their own copy.";

/** Whether `text` could be a repository of somebody: `owner/name`. */
export const isRepoName = (text: string): boolean => /^[\w.-]+\/[\w.-]+$/.test(text.trim());
