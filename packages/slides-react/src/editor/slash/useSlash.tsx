import { type JSX, type KeyboardEvent, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { TextEditorHandle } from "../../text/index.ts";
import { isEmptyPlaceholder } from "../canvas/empty.ts";
import { wordsOfCell } from "../clipboard/table.ts";
import { findElement } from "../session/scope.ts";
import type { EditorSession } from "../session/session.ts";
import type { OpenWords } from "../text-ui/open-words.ts";
import type { EditorUi } from "../ui-state.ts";
import type { Anchor } from "../ui/Popover.tsx";
import { type SlashItem, type SlashPlace, codeQuery, slashItems, slashQuery, slashRows } from "./model.ts";
import { SlashList } from "./SlashList.tsx";

interface Asked {
  query: string;
  anchor: Anchor;
}

interface Slash {
  /** Looks at the words before the caret: they changed, or the caret moved. */
  look(): void;
  /** The keys of the list while it is open, before the text takes them. */
  onKeyDownCapture(event: KeyboardEvent<HTMLElement>): void;
  list: JSX.Element | null;
}

/**
 * The "/" list of an open text box or cell: it opens under the caret, follows what is typed after the "/", and takes the arrows, Enter and Tab.
 * Escape leaves the "/" in the words. What is picked takes the "/" and its word away, and then does what the Insert menu does.
 */
export function useSlash({ session, ui, id, handle, words, place }: { session: EditorSession; ui: EditorUi; id: string; handle: RefObject<TextEditorHandle | null>; words: OpenWords; place: SlashPlace }): Slash {
  const [asked, setAsked] = useState<Asked | null>(null);
  const [at, setAt] = useState(0);
  // Escape was pressed for the "/" the caret is behind: the list stays away until the caret has left it.
  const waved = useRef(false);
  const context = useMemo(() => ({ session, ui }), [session, ui]);
  const open = asked !== null;
  const items = useMemo(() => (open ? slashItems(context, place) : []), [open, context, place]);
  const query = asked?.query ?? "";
  const rows = useMemo(() => slashRows(items, query), [items, query]);

  const look = useCallback((): void => {
    const text = handle.current;
    const before = !text || text.composing() ? null : text.beforeCaret();
    const typed = place === "code" ? codeQuery(before, text ? wordsOfCell(text.getText()) : null) : slashQuery(before);
    if (typed === null) waved.current = false;
    const where = typed === null || waved.current ? null : (text?.caretRect() ?? null);
    setAsked((now) => {
      if (typed === null || !where) return null;
      if (now?.query === typed) return now;
      return { query: typed, anchor: now?.anchor ?? where };
    });
    setAt(0);
  }, [handle, place]);

  // A box opened by typing "/" on it has the "/" before the first change of its own.
  useEffect(look, [look]);

  const close = useCallback((): void => {
    waved.current = true;
    setAsked(null);
  }, []);

  const pick = (item: SlashItem | undefined): void => {
    const text = handle.current;
    if (!item || !text || !asked) return;
    setAsked(null);
    text.cutBefore(asked.query.length + 1, !item.inText);
    if (item.inText) return void item.run(context);
    if (place === "cell") {
      // The row or column goes in round the cell, and the writing goes on in it.
      session.commitOpen();
      session.stopEditing();
      void item.run(context);
      if (session.state.cells) session.startEditingCell(session.state.cells);
      return;
    }
    // The box may have been opened only for this: then it is as it was before, and what is added is one step of undo.
    words.leave();
    session.stopEditing();
    const box = findElement(session.slide.elements, id);
    if (box && isEmptyPlaceholder(box)) session.select([id]);
    void item.run(context);
  };

  const onKeyDownCapture = (event: KeyboardEvent<HTMLElement>): void => {
    if (!asked || rows.length === 0 || event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    const last = rows.length - 1;
    const now = Math.min(at, last);
    if (event.key === "ArrowDown") setAt(now === last ? 0 : now + 1);
    else if (event.key === "ArrowUp") setAt(now === 0 ? last : now - 1);
    else if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey) pick(rows[now]);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return {
    look,
    onKeyDownCapture,
    list: asked && rows.length > 0 ? <SlashList rows={rows} grouped={query === ""} at={Math.min(at, rows.length - 1)} anchor={asked.anchor} onAt={setAt} onPick={pick} onClose={close} /> : null,
  };
}
