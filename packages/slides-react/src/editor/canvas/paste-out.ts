// A paste in an open text box of something that is no words: a picture, a table, or, in a box with nothing in it yet, a video or code. The
// words of the box stay as they are, and what was pasted goes on the slide: in the stead of an empty box, else in the free place.

import { singleLinkOf, toEmbedUrl } from "../../embed/embed-url.ts";
import { type ClipContents, contentsOf, picturesOfHtml, wordsOfHtml } from "../clipboard/format.ts";
import { codeOf } from "../clipboard/paste-code.ts";
import { tableOf } from "../clipboard/paste-table.ts";

/** Whether what is pasted belongs beside the words. `empty`: the box holds nothing, so it is only the place that was chosen. */
export function goesOut(contents: ClipContents, empty: boolean): boolean {
  if (contents.clip) return false;
  if (tableOf(contents)) return true;
  if (contents.text.trim() === "" && wordsOfHtml(contents.html) === "") return contents.files.length > 0 || picturesOfHtml(contents.html).length > 0;
  if (!empty) return false;
  const link = singleLinkOf(contents.text.trim());
  return (link !== null && toEmbedUrl(link)?.kind === "video") || codeOf(contents) !== null;
}

/** What a paste event carries, when it goes on the slide and not in the open box; null when the box takes it. */
export function pastedOut(data: DataTransfer | null, empty: boolean): ClipContents | null {
  const contents = contentsOf(data);
  return goesOut(contents, empty) ? contents : null;
}
