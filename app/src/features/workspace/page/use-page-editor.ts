// The page's text as the editor reports it, and what happens when the
// editor is ready: jumps to a heading or line, and the reader's place
// after a reload, or when the page comes back.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject, type UIEvent } from "react";

import { isoDay } from "../../../lib/dates";
import { focusIsFree } from "../../../lib/focus";
import { holdScroll, spotIn, type PageSpot } from "../../../lib/scroll-back";
import { useNews } from "../../../lib/use-kept";
import { goAlone, setLiveEditor, typedIn } from "../../live/live-page";
import type { PageEditorHandle } from "../../pages/editor/PageEditor";
import { presentingIn } from "../../pages/editor/sections/presenting";
import { titleOf } from "../names";
import { useWorkspace } from "../store";
import { takeCarriedUndo } from "./carry";
import { noteAt } from "../tree";
import { usePageJump, usePageJumps } from "./jump";
import { leave } from "./left-at";
import { setPageHistory, setPageInsert, setPageShow, setPageView } from "./open-page";
import { pageShown } from "../opening";
import type { PageSession } from "./page-session";
import type { LoadedNote } from "./use-note-session";

interface PageEditorOptions {
  loaded: LoadedNote;
  session: PageSession;
  journal: boolean;
  compact: boolean;
  headless: boolean;
  editor: RefObject<PageEditorHandle | null>;
  /** The page's text column, inside the scrolling `.kasten-page-main`. */
  bodyRoot: RefObject<HTMLDivElement | null>;
  /** The tab whose page this is, which remembers where it was left; null in a peek or a card. */
  tab: string | null;
  paneId: string;
  /** Starts the page again on a text its editor could not take in place. */
  onRestart: (session: PageSession, body: string) => void;
}

/** The page's text as typed, held outside React state: typing draws only
 * what reads it (`useBody`), not the whole page. */
export interface BodyStore {
  get(): string;
  set(next: string): void;
  subscribe(listener: () => void): () => void;
}

function bodyStore(initial: string): BodyStore {
  let text = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => text,
    set(next) {
      if (next === text) return;
      text = next;
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** The page's text, drawn again on each change while `on`; "" when not. */
export function useBody(store: BodyStore, on: boolean): string {
  return useSyncExternalStore(store.subscribe, () => (on ? store.get() : ""));
}

/** Whether the page has no text yet: draws again only when that changes. */
export function useBlank(store: BodyStore, on: boolean): boolean {
  return useSyncExternalStore(store.subscribe, () => on && !store.get().trim());
}

/** How far below the top of what is in view Enter puts the cursor: about the second line. */
const BELOW_TOP = 40;

/** Whether a link to a heading or to words of this page is about to be followed: it decides where the page is scrolled. */
const jumping = (path: string): boolean => usePageJump.getState().jump?.path === path;

export function usePageEditor({ loaded, session, journal, compact, headless, editor, bodyRoot, tab, paneId, onRestart }: PageEditorOptions) {
  const [body] = useState(() => bodyStore(loaded.body));
  const onBody = useCallback(
    (next: string) => {
      typedIn(session);
      session.editBody(next);
      // The session may have joined it with what came from elsewhere.
      body.set(session.text);
    },
    [session, body],
  );
  const onArriving = useCallback((arriving: boolean) => session.expect(arriving), [session]);
  // A page the editor cannot turn into Markdown is not saved, and says so.
  const onSaveFailed = useCallback((words: string, message: string) => session.failEdit(words, message), [session]);
  const [editorReady, setEditorReady] = useState(0);
  usePageJumps(session.path, editor, editorReady, bodyRoot);
  /** Where the page is, kept as it scrolls: once it is hidden or gone, its box says 0. */
  const spot = useRef<PageSpot>({ scroll: 0 });
  const onScroll = useCallback(
    (event: UIEvent<HTMLElement>) => {
      // The slides of a page that is presented scroll it too: the reader's place is the one from before.
      if (event.target !== event.currentTarget || presentingIn(bodyRoot.current)) return;
      spot.current = spotIn(event.currentTarget, bodyRoot.current);
    },
    [bodyRoot],
  );
  /** A page that comes back shows from its first frame on where the reader was, not its top until the text is there. */
  const hold = useRef<ReturnType<typeof holdScroll> | null>(null);
  const news = useNews();
  useLayoutEffect(() => {
    const room = bodyRoot.current;
    const box = room?.closest<HTMLElement>(".kasten-page-main");
    // A tab shown again kept everything but its scroll, which a hidden box forgets.
    const { scroll = 0, into } = (news(loaded, session) ? loaded.keep : spot.current) ?? {};
    if (!room || !box || scroll === 0 || jumping(session.path)) return;
    spot.current = { scroll, into };
    const held = (hold.current = holdScroll(box, room, spot.current));
    // The text is there already when an editor was ready for it.
    if (editor.current) held.filled();
    return () => held.end();
  }, [loaded, session, bodyRoot, editor, news]);
  /** The page has been set up: its tab shown again brings back the same editor, as it was left. */
  const settled = useRef(false);
  /** A page just opened has the focus on what scrolls (shell/page-focus.ts): it says which page that is, and Enter goes on into the text, where the reader is. */
  const name = useWorkspace((s) => titleOf(noteAt(s.notes, session.path) ?? loaded.note.meta));
  useEffect(() => {
    const box = compact || headless ? null : bodyRoot.current?.closest<HTMLElement>(".kasten-page-main");
    if (!box) return;
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", name);
    const intoText = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.target !== box || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const handle = editor.current;
      const room = bodyRoot.current?.getBoundingClientRect();
      if (!handle || !room) return;
      event.preventDefault();
      const top = box.getBoundingClientRect().top;
      if (room.top >= top) handle.focusStart();
      else handle.focusAt(room.left + room.width / 2, top + BELOW_TOP);
    };
    box.addEventListener("keydown", intoText);
    return () => box.removeEventListener("keydown", intoText);
  }, [name, compact, headless, bodyRoot, editor]);
  const onReady = useCallback(
    (handle: PageEditorHandle | null) => {
      const last = editor.current;
      editor.current = handle;
      if (!handle) {
        const caret = last?.caret() ?? null;
        leave(session, tab, { ...spot.current, caret, focused: caret !== null, heading: last?.heading() ?? null, line: last?.line() ?? null });
        setPageHistory(session, null);
        setPageInsert(session, null);
        setPageShow(session, null);
        setLiveEditor(session, null);
        return setPageView(session, null);
      }
      setEditorReady((n) => n + 1);
      pageShown(session.path);
      setPageView(session, () => ({ ...spot.current, caret: handle.caret(), heading: handle.heading(), line: handle.line(), focused: handle.focused() }));
      setPageHistory(session, handle.history);
      // A peek that became the full page goes on with its undo.
      const undo = takeCarriedUndo(session.path);
      if (undo) handle.history.take(undo);
      setPageInsert(session, handle.insertView);
      setPageShow(session, (next) => {
        if (!handle.show(next)) return false;
        goAlone(session);
        body.set(next);
        return true;
      });
      setLiveEditor(session, handle, { onText: body.set, restart: (text) => onRestart(session, text) });
      hold.current?.filled();
      if (settled.current) return;
      settled.current = true;
      const { keep } = loaded;
      if (keep && keep.caret !== null) {
        // Only the pane the person is in takes the focus, and only when nothing else has it.
        const focus = Boolean(keep.focused) && focusIsFree() && useWorkspace.getState().layout.focus === paneId;
        if (!jumping(session.path)) handle.placeCaret(keep.caret, focus);
      } else if ((journal || (tab !== null && loaded.note.meta.kind !== "project")) && !compact && !headless && !loaded.body.trim()) {
        // An empty page or journal day is there to be written in, unless the person went on elsewhere while it loaded.
        if (focusIsFree() && useWorkspace.getState().layout.focus === paneId) handle.focusStart();
      } else if (journal && tab !== null && loaded.note.meta.title === isoDay(new Date()) && focusIsFree() && useWorkspace.getState().layout.focus === paneId) {
        // Today goes on where it ends, also when it began with a template: the page is opened to write in.
        if (!jumping(session.path)) handle.focusEnd();
      } else if (tab !== null && document.activeElement === document.body && useWorkspace.getState().layout.focus === paneId) {
        // Nothing has the keys, as when the window starts on this page: they scroll it.
        const box = bodyRoot.current?.closest<HTMLElement>(".kasten-page-main");
        if (!box) return;
        if (!box.hasAttribute("tabindex")) box.tabIndex = -1;
        box.dataset.focusRests = "";
        box.focus({ preventScroll: true });
      }
    },
    [loaded, session, journal, compact, headless, tab, paneId, body, onRestart],
  );
  // A window that closes puts no page away: where each one stands is kept as it goes.
  useEffect(() => {
    const going = () => {
      const handle = editor.current;
      if (!handle) return;
      const caret = handle.caret();
      leave(session, tab, { ...spot.current, caret, focused: caret !== null, heading: handle.heading(), line: handle.line() });
    };
    window.addEventListener("pagehide", going);
    return () => window.removeEventListener("pagehide", going);
  }, [session, tab, editor]);
  return { body, onBody, onArriving, onSaveFailed, editorReady, onReady, onScroll };
}
