// The highlights on a captured page: read from the vault, painted over the
// page's words, found again after every change by the exact rules (anchor.ts),
// and added, changed, moved and removed through the vault's ops. The page's
// text is never touched.

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";

import type { TextAnchor, TextHighlight, TextHighlightEdit } from "../../lib/vault/annotation-types";
import type { VaultClient } from "../../lib/vault/types";
import { useSettled } from "../../lib/use-settled";
import type { PageEditorHandle } from "../pages/editor/page-handle";
import { useStamp } from "../workspace/revision";
import { useWorkspace } from "../workspace/store";
import { placeHighlight, sectionAtOffset, type PageText, type Range, type Words } from "./anchor";
import { offsetsOf, positionsOf } from "./doc-text";
import { useTextHighlightRequests } from "./highlight-spot";
import { addMark, editMark, onMarks, removeMark } from "./page-marks";

/** What the highlights need of the open editor. */
export type HighlightEditor = Pick<PageEditorHandle, "annotationText" | "showWords" | "paint" | "placeCaret" | "caret">;

/** The most characters of one highlight (the core keeps 5,000). */
export const MOST_HIGHLIGHT = 4_000;

export interface PlacedHighlight {
  highlight: TextHighlight;
  /** Where its words are on the page, or null when they are not found (detached). */
  range: Range | null;
}

/** The highlight whose popup is open, and what opened it. */
export interface OpenedHighlight {
  id: string;
  /** Where the pointer was in it. */
  at?: { x: number; y: number };
  /** Its row in the list, for one whose words are not on the page. */
  row?: HTMLElement;
}

export interface HighlightsModel {
  /** The page's path. */
  path: string;
  /** Null until read. */
  placed: PlacedHighlight[] | null;
  error: string | null;
  /** Reads them again after an error. */
  again(): void;
  /** The one being looked at: painted stronger. */
  current: string | null;
  setCurrent(id: string | null): void;
  /** The one whose popup is open (HighlightPopHost.tsx). */
  opened: OpenedHighlight | null;
  open(id: string, at?: { x: number; y: number }, row?: HTMLElement): void;
  close(): void;
  /** The highlight the caret is in, if any. */
  atCaret(): string | null;
  /** Highlights words in a colour, with a comment if given; false when refused (the reason is a toast). Words that are a highlight already get the new colour. */
  add(words: Words, color: string, comment?: string | null): Promise<boolean>;
  edit(id: string, edit: TextHighlightEdit): Promise<boolean>;
  remove(id: string): Promise<boolean>;
  /** Moves a highlight to other words. */
  attach(id: string, words: Words): Promise<void>;
  /** Scrolls to a highlight's words and puts the caret at their end; false when they are not on the page. */
  show(item: PlacedHighlight): boolean;
}

/** How long a highlight that a link leads to is drawn stronger. */
const FLASH_MS = 1800;

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));
const toast = (err: unknown) => useWorkspace.getState().toast(errorText(err), "failed");

/** A highlight's place for the words picked: the quote, what stands around it and, on a page with sections, the section it is in. */
function textAnchor(text: PageText | null, words: Words): TextAnchor {
  const section = text && text.sections.length > 1 ? text.sections[sectionAtOffset(text, words.from)]?.title : undefined;
  return { quote: words.quote, prefix: words.prefix, suffix: words.suffix, ...(section ? { section } : {}) };
}

interface Options {
  client: VaultClient;
  path: string;
  editor: RefObject<HighlightEditor | null>;
  ready: number;
  body: string;
  /** Nothing is read or painted while this is false (a page that was not kept from the web). */
  enabled: boolean;
}

export function useTextHighlights({ client, path, editor, ready, body, enabled }: Options): HighlightsModel {
  const stamp = useStamp("annotations");
  const [list, setList] = useState<TextHighlight[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [current, setCurrent] = useState<string | null>(null);
  const [opened, setOpened] = useState<OpenedHighlight | null>(null);

  // Changed from anywhere, the page shows it at once.
  useEffect(() => {
    if (!enabled) return;
    return onMarks((note, change) => {
      if (note === path) setList((was) => change(was ?? []));
    });
  }, [enabled, path]);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    // Through a promise, so a client without the call is an error shown, not a crash.
    Promise.resolve()
      .then(() => client.textHighlights(path))
      .then(
        (found) => {
          if (!live) return;
          setList(found);
          setError(null);
        },
        (err: unknown) => {
          if (live) setError(errorText(err));
        },
      );
    return () => {
      live = false;
    };
  }, [client, path, stamp, enabled, round]);

  // Painted over the words, again whenever the editor starts again.
  useEffect(() => {
    if (!enabled || !list) return;
    editor.current?.paint(list.map((h) => ({ id: h.id, color: h.color, anchor: h.anchor, current: h.id === (opened?.id ?? current) })));
  }, [enabled, list, current, opened, ready, editor]);
  useEffect(
    () => () => {
      editor.current?.paint([]);
    },
    [editor, enabled],
  );

  // The whole page is read for it: once the typing pauses, not with every save.
  const settled = useSettled(body);
  const text = useMemo(() => (enabled ? (editor.current?.annotationText() ?? null) : null), [editor, enabled, ready, settled]);
  const placed = useMemo(() => (list && text ? list.map((highlight) => ({ highlight, range: placeHighlight(highlight.anchor, text) })) : null), [list, text]);

  const replace = useCallback((changed: TextHighlight) => setList((was) => (was ? was.map((h) => (h.id === changed.id ? changed : h)) : was)), []);

  const latest = useRef({ placed, text });
  latest.current = { placed, text };

  const edit = useCallback((id: string, change: TextHighlightEdit) => editMark(path, id, change), [path]);

  const add = useCallback(
    async (words: Words, color: string, comment?: string | null) => {
      const { placed: now, text: page } = latest.current;
      const same = now?.find(({ range }) => range && range.from === words.from && range.to === words.to)?.highlight;
      const said = comment?.trim();
      // One comment is not written over another: the words get a second highlight then.
      if (same && !(said && same.comment)) return editMark(path, same.id, { color, ...(said ? { comment: said } : {}) });
      return addMark(path, { anchor: textAnchor(page, words), color, ...(said ? { comment: said } : {}) });
    },
    [path],
  );

  const remove = useCallback(
    async (id: string) => {
      const mark = latest.current.placed?.find((p) => p.highlight.id === id)?.highlight;
      return mark ? removeMark(path, mark) : false;
    },
    [path],
  );

  const attach = useCallback(
    async (id: string, words: Words) => {
      try {
        replace(await client.moveTextHighlight(path, id, textAnchor(latest.current.text, words)));
      } catch (err) {
        toast(err);
      }
    },
    [client, path, replace],
  );

  const again = useCallback(() => setRound((n) => n + 1), []);

  const show = useCallback(
    (item: PlacedHighlight) => {
      const { range, highlight } = item;
      if (!range || !editor.current?.showWords(range, highlight.anchor.quote)) return false;
      // Not left selected: the bar for selected words would stand over the highlight.
      const at = positionsOf(editor.current.annotationText(), range);
      if (at) editor.current.placeCaret(at.to, true);
      return true;
    },
    [editor],
  );

  const open = useCallback((id: string, at?: { x: number; y: number }, row?: HTMLElement) => setOpened({ id, ...(at ? { at } : {}), ...(row ? { row } : {}) }), []);
  const close = useCallback(() => setOpened(null), []);
  const atCaret = useCallback(() => {
    const caret = editor.current?.caret() ?? null;
    if (caret === null) return null;
    const { from } = offsetsOf(editor.current!.annotationText(), caret, caret);
    return latest.current.placed?.findLast(({ range }) => range && range.from <= from && from <= range.to)?.highlight.id ?? null;
  }, [editor]);

  // A link to a highlight: shown as soon as the page and its highlights are there.
  const [wanted, setWanted] = useState<string | null>(null);
  useTextHighlightRequests(path, setWanted);
  useEffect(() => {
    if (!wanted || !placed || !enabled) return;
    setWanted(null);
    const item = placed.find((p) => p.highlight.id === wanted);
    if (!item || !show(item)) return void useWorkspace.getState().toast(item ? "The words of that highlight are not on the page any more" : "That highlight is not on the page any more");
    setCurrent(wanted);
    // Longer than this effect lives: it runs again as what was wanted is forgotten.
    window.setTimeout(() => setCurrent((now) => (now === wanted ? null : now)), FLASH_MS);
  }, [wanted, placed, enabled, show]);

  return { path, placed, error, again, current, setCurrent, opened, open, close, atCaret, add, edit, remove, attach, show };
}
