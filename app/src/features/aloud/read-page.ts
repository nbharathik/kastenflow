// Has the player read a page: the words picked, from the caret, or from the
// start with the title first.

import { useWorkspace } from "../workspace/store";
import { follow } from "./follow";
import { languageOf } from "./language";
import { markSentence, placeNow, setPlaces, type Place } from "./mark";
import { startAloud, stopAloud } from "./player";
import { onReadableClosed, type Readable, type ReadFrom } from "./registry";
import { onTabClosed, tabOf } from "./tab-of";
import { sentenceAt, sentencesOf, type Sentence } from "./sentences";

/** The page's title as it stands over the text, unsaved letters included. */
const titleOver = (dom: HTMLElement): string => dom.closest(".kasten-page")?.querySelector<HTMLTextAreaElement>("textarea.kasten-page-title")?.value.trim() ?? "";

export function readPage({ view, caretPut }: Readable, from: ReadFrom): void {
  const { doc, selection } = view.state;
  const lang = languageOf(doc.textBetween(0, doc.content.size, " "), navigator.language || "en");
  const picked = from === "here" && !selection.empty;
  let sentences: Sentence[] = sentencesOf(doc, { lang, only: picked ? { from: selection.from, to: selection.to } : undefined });
  const title = titleOver(view.dom);
  const start = from === "here" && !picked && caretPut() ? sentenceAt(sentences, selection.head) : 0;
  // The title is the first sentence, with no place in the text.
  const titled = !picked && title !== "";
  if (titled) sentences = [{ text: title, from: 0, to: 0 }, ...sentences];
  if (sentences.length === 0) return useWorkspace.getState().toast(picked ? "There are no words to read in what is picked" : "This page has no words to read yet");

  // What was read until now takes its places out of the page first.
  stopAloud();
  setPlaces(view, places(sentences));
  let ended = false;
  const unhear = onReadableClosed((closed) => {
    if (closed !== view) return;
    ended = true;
    stopAloud();
  });
  const unwatch = onTabClosed(tabOf(view.dom), stopAloud);
  startAloud({
    label: title || "Untitled",
    lang,
    lines: sentences.map((s) => s.text),
    start: start > 0 && titled ? start + 1 : start,
    onLine: (at, before) => {
      markSentence(view, at);
      follow(view, at, before);
    },
    has: (at) => (titled && at === 0) || placeNow(view, at) !== null,
    onStop: () => {
      unhear();
      unwatch();
      if (!ended && !view.isDestroyed) setPlaces(view, []);
    },
  });
}

const places = (sentences: readonly Sentence[]): Place[] => sentences.map(({ from, to, block }) => (block ? { from, to, block } : { from, to }));
