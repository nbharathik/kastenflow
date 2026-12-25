import { type JSX, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { followLink, openInWindow } from "../../pages/follow.ts";
import { openPage } from "../../pages/open.ts";
import { NotePages, Notes } from "../../present/notes.tsx";
import { undoKey } from "../filmstrip/keys.ts";
import type { EditorSession } from "../session/session.ts";
import { TypingRest } from "../typing-rest.ts";
import { useEditorValue } from "../useEditor.ts";
import { useNews } from "../../use-kept.ts";
import { type Style, styleOfKey } from "./format.ts";
import { NoteTools } from "./NoteTools.tsx";
import { linkPage, placeIn } from "./page-link.ts";
import { insertWords } from "./pasted.ts";
import { applyRich, inlineShortcut, lineShortcut } from "./rich.ts";
import { toMarkdown } from "./to-markdown.ts";

/** The seed is only copied from: its links are to be links, and nobody presses them there. */
const drawnLinks = (): void => {};

/** How long after the last key the words are written to the slide. */
export const WRITE_DELAY = 600;

/** Words a slide would not take, by its id: they wait here, not in the box, so folding the notes or showing another slide does not lose them. */
const refused = new WeakMap<EditorSession, Map<string, string>>();
const waiting = (session: EditorSession): Map<string, string> => {
  let words = refused.get(session);
  if (!words) refused.set(session, (words = new Map()));
  return words;
};

interface Props {
  session: EditorSession;
  slideId: string;
  /** What the box holds, as it is typed. */
  onWords?(markdown: string): void;
  /** Escape was pressed; the words are written by then. */
  onLeave(from: HTMLElement): void;
}

/**
 * The notes of one slide, written in like a page: bold shows bold and a list shows as a list, the way the presenter sees them, and
 * no Markdown marks show (the deck keeps them as Markdown all the same). What is typed stays here until it is written to the slide:
 * a moment after the last key, now and then while somebody types on, when the focus leaves, and when this editor goes away because
 * another slide is shown.
 */
export function NotesEditor({ session, slideId, onWords, onLeave }: Props): JSX.Element {
  const stored = useEditorValue(session, (state) => state.deck.slides.find((slide) => slide.id === slideId)?.notes ?? "");
  const [held] = useState(() => waiting(session).get(slideId) ?? null);
  const pending = useRef<string | null>(held);
  const timer = useRef<number | undefined>(undefined);
  const [rest] = useState(() => new TypingRest());
  const box = useRef<HTMLDivElement>(null);
  const seedBox = useRef<HTMLDivElement>(null);
  /** The Markdown the box shows now: what it was filled with, or what was typed since. */
  const shown = useRef<string | null>(null);
  // The notes drawn out of sight, then copied into the box: the box's own content is the person's, never React's.
  const [seed, setSeed] = useState({ text: held ?? stored });
  const [empty, setEmpty] = useState((held ?? stored) === "");
  const unfilled = useNews();

  const write = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    rest.over();
    const text = pending.current;
    if (text === null) return;
    pending.current = null;
    waiting(session).delete(slideId);
    // A slide that has gone has no notes to write.
    if (!session.state.deck.slides.some((slide) => slide.id === slideId)) return;
    session.slides.setNotes(text, slideId);
    const written = session.state.deck.slides.find((slide) => slide.id === slideId)?.notes ?? "";
    if (written === text) return;
    pending.current = text;
    waiting(session).set(slideId, text);
  }, [session, slideId, rest]);

  // Goes before the editor leaves, and before the session ends.
  useLayoutEffect(() => write, [write]);
  // The session's flush (quit, switching vaults, "Keep mine") writes the words still waiting here too.
  useEffect(() => session.registerOpenWriter(write), [session, write]);

  useLayoutEffect(() => {
    const target = box.current;
    // Filled once with each: shown again with its tab, the box has what was typed since, and the caret in it.
    if (!target || !unfilled(seed)) return;
    const drawn = seedBox.current?.firstElementChild;
    target.replaceChildren(...(drawn ? [...drawn.cloneNode(true).childNodes] : []));
    shown.current = seed.text;
    setEmpty(seed.text === "");
  }, [seed]);

  // Notes changed from outside (undo, another window) while nothing typed is waiting: the box shows them.
  useLayoutEffect(() => {
    if (pending.current === null && stored !== shown.current) setSeed({ text: stored });
  }, [stored]);

  const typed = () => {
    const target = box.current;
    if (!target) return;
    const text = toMarkdown(target);
    shown.current = text;
    // Anything typed, even one space or an empty bullet, hides the hint.
    setEmpty(target.textContent === "" && !target.querySelector("li, h3, h4, blockquote, pre"));
    pending.current = text;
    onWords?.(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(write, rest.wait(WRITE_DELAY));
  };

  const style = (which: Style) => {
    const target = box.current;
    if (!target) return;
    applyRich(target, which);
    typed();
  };

  const { host } = session;
  const link = async (): Promise<void> => {
    const target = box.current;
    if (!target || !host.pickPage) return;
    const place = placeIn(target);
    try {
      const page = await host.pickPage();
      // Another slide may be shown by now; its notes are not these.
      if (!page || box.current !== target || !target.isConnected) return;
      linkPage(target, target.contains(place.commonAncestorContainer) ? place : placeIn(target), page);
      typed();
    } catch (error) {
      host.notify?.(error instanceof Error ? error.message : String(error), "failed");
    }
  };

  return (
    <div className="ks-notes-body">
      <NoteTools session={session} slideId={slideId} onLink={() => void link()} />
      <div
        ref={box}
        className="ks-notes-text ks-show-notes"
        role="textbox"
        aria-multiline="true"
        aria-label="Speaker notes for this slide"
        contentEditable
        suppressContentEditableWarning
        spellCheck
        data-empty={empty}
        data-placeholder="Click to add speaker notes"
        onFocus={() => document.execCommand?.("defaultParagraphSeparator", false, "p")}
        onInput={(event) => {
          // Markdown typed as on a page: `- ` makes a list, `**words**` bold, and the marks go.
          const input = event.nativeEvent as InputEvent;
          if (input.inputType === "insertText" && box.current && !lineShortcut(box.current)) inlineShortcut(box.current);
          typed();
        }}
        onBlur={write}
        // Only the words come in: what is pasted takes the notes' own styles.
        onPaste={(event) => {
          event.preventDefault();
          event.stopPropagation();
          insertWords(event.clipboardData.getData("text/plain"));
          typed();
        }}
        // A press puts the caret in a link, as on a page; with Ctrl it opens.
        onClick={(event) => {
          const href = event.target instanceof Element ? event.target.closest("a")?.getAttribute("href") : null;
          if (!href || !(event.ctrlKey || event.metaKey)) return;
          event.preventDefault();
          followLink(href, { page: (path, section) => void openPage(host, path, section), web: (address) => (host.openUrl ? host.openUrl(address) : openInWindow(address)) });
        }}
        onKeyDown={(event) => {
          if (host.pickPage && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "k") {
            event.preventDefault();
            event.stopPropagation();
            void link();
            return;
          }
          if (undoKey(event, session, pending.current !== null)) return;
          const key = styleOfKey(event);
          if (key) {
            event.preventDefault();
            event.stopPropagation();
            style(key);
            return;
          }
          if (event.key !== "Escape") return;
          event.preventDefault();
          write();
          onLeave(event.currentTarget);
        }}
      />
      <div ref={seedBox} hidden aria-hidden="true">
        <NotePages.Provider value={drawnLinks}>
          <Notes markdown={seed.text} />
        </NotePages.Provider>
      </div>
    </div>
  );
}
