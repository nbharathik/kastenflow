// A link to a page of the host in the speaker notes: it is put in here, and the notes keep it as any other link in Markdown.

import { makePageLink } from "../../pages/links.ts";

/** The selection when it is in `root`, or the end of `root`: where a link goes that is chosen in a window over the notes. */
export function placeIn(root: HTMLElement): Range {
  const picked = root.ownerDocument.getSelection();
  if (picked && picked.rangeCount > 0 && root.contains(picked.getRangeAt(0).commonAncestorContainer)) return picked.getRangeAt(0).cloneRange();
  const end = root.ownerDocument.createRange();
  // In the last line rather than under it.
  end.selectNodeContents(root.lastElementChild ?? root);
  end.collapse(false);
  return end;
}

/** Makes the words picked at `place` a link to `page`, or writes its name there; the caret then stands after it. */
export function linkPage(root: HTMLElement, place: Range, page: { path: string; title: string }): void {
  const doc = root.ownerDocument;
  const link = doc.createElement("a");
  link.setAttribute("href", makePageLink(page.path));
  // One link in another, or lines in a link, are not to be: the words alone are.
  const words = place.toString().trim();
  link.textContent = (words || page.title).replaceAll(/[[\]\n]+/g, " ");
  place.deleteContents();
  const { startContainer: at, startOffset } = place;
  const joined = !words && /\S$/.test(at instanceof Text ? at.data.slice(0, startOffset) : (at.childNodes[startOffset - 1]?.textContent ?? ""));
  place.insertNode(link);
  if (joined) link.before(" ");
  const after = doc.createTextNode("\u200B");
  link.after(after);
  root.focus({ preventScroll: true });
  const caret = doc.createRange();
  caret.setStart(after, 1);
  const picked = doc.getSelection();
  picked?.removeAllRanges();
  picked?.addRange(caret);
}
