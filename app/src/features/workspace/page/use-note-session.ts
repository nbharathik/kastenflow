// Loads a note and keeps a PageSession for it while its page is open (or its
// tab is put away and kept ready):
// reloads after a conflict, a merge or a change on disk, follows renames,
// writes what is waiting when the page closes or the window loses focus,
// and has the core commit the typing on leaving the page. Typing not yet
// written is kept on this computer too (unsaved.ts) and put back when the
// page opens after a crash.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { mark } from "../../../lib/trace";
import { useGone } from "../../../lib/use-kept";
import { takeArrived } from "../../live/live-page";
import type { NoteFile, VaultClient } from "../../../lib/vault/types";
import { historyHas } from "../../health/history-has";
import { editorSoon } from "../../pages/editor/ready";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { nowAt } from "../drafts";
import { settleStats } from "../note-stats";
import { whereChanged } from "../own-window";
import { useWorkspace } from "../store";
import { noteAt } from "../tree";
import { takeAhead } from "./ahead";
import { carriedView } from "./carry";
import { keepsTyping, leaveWords } from "./kept-typing";
import { leftAt } from "./left-at";
import { flushOpenPage, heldOpen, leftOn, pageView, passTyping, registerPage, sessionsOn, shareSaved, showInPage, type PageView } from "./open-page";
import { PageSession } from "./page-session";
import { sayNotSaved } from "./save-notice";
import { saveStates, type SaveStates } from "./save-state";
import { forgetLegacy, keepUnsaved, legacyUnsavedFor, setAside, toRestore, typedNow as isTypedNow, unsavedFor, writeUnsavedNow } from "./unsaved";
import { rememberTitle } from "./value-steps";

export interface LoadedNote {
  note: NoteFile;
  prefix: string;
  /** What the editor shows: the note's body, or typing waiting to be written. */
  body: string;
  /** Changes when the page starts again, and its editor with it. A change that goes into the running editor leaves it. */
  version: number;
  /** Where the reader was, when this is a reload or the page comes back. */
  keep: PageView | null;
}

export { flushOpenPage };

/** Sessions being closed, by the path they were writing to: a page opened
 * again meanwhile reads the note only after the write has landed. */
const closing = new Map<string, Promise<void>>();

/** How long to wait for a frame before going on without it: a window that is hidden draws none. */
const FRAME_FALLBACK_MS = 50;

/** Runs `run` in the next frame (or after the fallback); returns what takes it back. */
function onNextFrame(run: () => void): () => void {
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    cancel();
    run();
  };
  const frame = typeof requestAnimationFrame === "function" ? requestAnimationFrame(once) : null;
  const timer = setTimeout(once, frame === null ? 0 : FRAME_FALLBACK_MS);
  const cancel = () => {
    done = true;
    if (frame !== null) cancelAnimationFrame(frame);
    clearTimeout(timer);
  };
  return cancel;
}

/** Sessions that were closed (their page was left or put away): whatever their last writes find, the page that is open now is not theirs. */
const retired = new WeakSet<PageSession>();

/** Sessions with typing that waits while the same page, open once more in this window (beside itself, in a peek), saved its own. The
 * two are joined by the next save, and there is nothing to tell: the person typed both. */
const joining = new WeakSet<PageSession>();

/** What says how each session's saves stand; what it said goes when the session ends with everything written. */
const states = new WeakMap<PageSession, SaveStates>();

/** Whether `one` is the session of the page that is open: it is the hook's current one and has not been closed. */
const isOpen = (current: { current: PageSession | null }, one: PageSession): boolean => current.current === one && !retired.has(one);

/** `tab` is the tab whose page this is: going back to a page in it goes on where that page was left. */
export function useNoteSession(client: VaultClient, path: string, tab: string | null = null) {
  const [loaded, setLoaded] = useState<LoadedNote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const session = useRef<PageSession | null>(null);
  const forget = useRef<(() => void) | null>(null);
  /** Looks at the page's file, and takes it in when it changed. */
  const look = useRef<() => void>(() => {});
  const version = useRef(0);
  /** The tab is put away, and kept ready. */
  const hidden = useRef(false);
  /** A page that could not be opened stands where the open one was, whose editor is gone. */
  const failed = useRef(false);

  /** Writes a session's last edits; leaving the note also commits them. */
  const finish = useCallback(
    (last: PageSession | null, leaving: boolean) => {
      if (!last) return;
      retired.add(last);
      if (client.kind !== "preview") leaveWords(last);
      const path = last.path;
      const done = last.close().then(() => {
        // The lists (dashboard, calendar, cards) take in the new counts now, not up to 2 s after.
        settleStats();
        if (!last.unsaved) states.get(last)?.end();
        if (leaving) void client.commitEdits().catch(() => {});
      });
      const landed = done.catch(() => {}).finally(() => {
        if (closing.get(path) === landed) closing.delete(path);
      });
      closing.set(path, landed);
    },
    [client],
  );

  /** Puts `note`, what the page's file says now, into the running editor, with the typing that waits: the caret, the page's undo and
   * the keys being pressed go on in it. False when that cannot be: the page has no editor now, or both changed the same words. */
  const takeIn = useCallback((one: PageSession, note: NoteFile, body = one.with(note)): boolean => {
    if (body === null || (one.live && one.writing) || !isOpen(session, one) || !showInPage(one, body)) return false;
    one.goOn(note, body);
    const { prefix } = splitFrontmatter(note.text);
    setLoaded((was) => was && { ...was, note, prefix, body });
    return true;
  }, []);

  /** The same for a version somebody else wrote, block by block and in view: what touches the block being written in waits. */
  const arrived = useCallback(
    (one: PageSession, note: NoteFile, base: string, quiet: boolean): boolean => {
      const { prefix } = splitFrontmatter(note.text);
      const shows = (body: string) => session.current === one && setLoaded((was) => was && { ...was, note, prefix, body });
      return isOpen(session, one) && takeArrived(one, note, base, { client, quiet, shows });
    },
    [client],
  );

  const start = useCallback(
    (note: NoteFile, keep: PageView | null = null, pending: string | null = null, ahead = false) => {
      passTyping(session.current);
      // Typing that came in while this page was read again goes on top of what was read, not into a save nobody sees.
      if (session.current && nowAt(session.current.path) === nowAt(note.meta.path)) pending ??= session.current.handOver(note);
      finish(session.current, session.current !== null && session.current.path !== note.meta.path);
      const workspace = useWorkspace.getState();
      const kept = client.kind === "preview";
      // Typing a crash kept from being written goes back in, based on the
      // version it was typed on, so its save joins the two or keeps a copy.
      let base = note.hash;
      let restored = false;
      let typedNow = false;
      let retitled: string | undefined;
      // Closed before its file took everything, and opened again while the app still tries: this page goes on with that.
      const closedBefore = pending === null ? leftOn(note.meta.path) : undefined;
      const joined = closedBefore?.with(note) ?? null;
      const left = closedBefore?.giveOver() ?? null;
      if (closedBefore && left) {
        states.get(closedBefore)?.end();
        // Where both changed the same words, its save is still on the version it was typed on, so the core keeps a copy.
        if (left.body !== null) pending = joined ?? left.body;
        if (left.body !== null && joined === null) base = left.base;
      }
      // What another pane has typed in this page and not saved yet is not left over: it comes with that pane's save.
      if (pending === null && !left && !kept && !heldOpen(note.meta.path, session.current)) {
        let unsaved = unsavedFor(note.meta.path);
        // Words that could not be written as the page never take its place: they stay among what was left.
        if (unsaved?.words) {
          setAside(note.meta.path, unsaved);
          unsaved = null;
        }
        // Typing kept before 1.2.5 names no vault: it is offered once, and only to the note whose id it carries.
        let legacy = false;
        if (!unsaved) {
          const old = legacyUnsavedFor(note.meta.path);
          if (old && old.id !== null && old.id === note.meta.id) {
            unsaved = old;
            legacy = true;
          }
        }
        const what = toRestore(unsaved, note, splitFrontmatter(note.text).body);
        if (what === "forget") {
          keepUnsaved(note.meta.path, null);
          if (legacy) forgetLegacy(note.meta.path);
        }
        if (what === "restore" && unsaved) {
          base = unsaved.base;
          pending = unsaved.body;
          retitled = unsaved.retitled;
          restored = true;
          typedNow = isTypedNow(note.meta.path);
          if (legacy) {
            // Under its new key first, then the old one goes: it is never in neither.
            keepUnsaved(note.meta.path, unsaved);
            writeUnsavedNow();
            forgetLegacy(note.meta.path);
          }
        }
      }
      // A file from an old program is read as what it is; the first change to it writes it anew, which is said once.
      let other = note.encoding ?? null;
      const next: PageSession = new PageSession(client, note.meta.path, note, {
        onState: (state) => {
          if (state === "saved") {
            told = null;
            joining.delete(next);
          }
          says.say(state);
        },
        onNote: (saved) => {
          workspace.noteChanged(saved.meta);
          for (const other of sessionsOn(saved.meta.path)) if (other !== next && other.busy) joining.add(other);
          shareSaved(next, saved);
          if (other && !saved.encoding) {
            useWorkspace.getState().toast(`“${saved.meta.title}” was in ${other} and is saved as UTF-8 now, like every page${historyHas(note.meta.path) ? ". The file as it was is in the history" : ""}`);
            other = null;
          }
        },
        onRenamed: (from, renamed) => {
          // Typing that still waits to be written follows the note to its new path (it is written next, and
          // forgotten then), so a crash between the rename and that write loses nothing.
          keepTyping(next.keeps, next.currentHash);
          rememberTitle(noteAt(useWorkspace.getState().notes, from), renamed);
          void useWorkspace.getState().renamed(from, renamed);
        },
        onUnsaved: (body, hash) => keepTyping(body, hash),
        onConflict: (copy, current) => {
          const ws = useWorkspace.getState();
          void ws.refresh();
          if (!isOpen(session, next)) {
            // The page was left while its last edits were being written: what is open now is not this page, so only say where the edits went.
            ws.toast(`“${current.meta.title}” changed ${whereChanged(current.meta.path)} as you left it, so your last edits were kept in a copy`, { label: "Open the copy", run: () => useWorkspace.getState().openPath(copy) });
            return;
          }
          setConflict(copy);
          // Words that did not get into the copy are still the session's to save: it hands them on, or ends with them.
          if (next.keeps !== null || !takeIn(next, current)) start(current);
        },
        onMerged: (merged, waiting) => {
          const ws = useWorkspace.getState();
          const own = joining.delete(next);
          if (!isOpen(session, next)) {
            if (!own) ws.toast(`“${merged.meta.title}” also changed ${whereChanged(merged.meta.path)} as you left it; both edits were kept`);
            // Typing that still waited goes on top of the merged page, as the page would have written it.
            if (waiting !== null) void client.saveBody(merged.meta.path, waiting, merged.hash).catch((err: unknown) => useWorkspace.getState().toast(`Could not save: ${err instanceof Error ? err.message : String(err)}`, "failed"));
            return;
          }
          if (!takeIn(next, merged, waiting ?? undefined)) start(merged, pageView(next), waiting);
          if (!own) ws.toast(`This page also changed ${whereChanged(merged.meta.path)}; both edits were kept`);
        },
        onLate: (before, typed) => {
          // A key pressed as the page started again: it goes on top of the page that took this one's place.
          const now = session.current;
          if (!now || now === next || retired.has(now) || nowAt(now.path) !== nowAt(next.path)) return;
          const joined = now.join(before, typed);
          if (joined === null) return;
          now.editBody(joined);
          void now
            .flush()
            .then(() => client.read(now.path))
            .then((fresh) => session.current === now && start(fresh, pageView(now)), () => {});
        },
        onError: (message) => {
          // Each pause in typing and each later try fails the same way: it is said once, and the page's row goes on saying it.
          if (message === told) return;
          told = message;
          if (next.failing) sayNotSaved({ path: next.path, title: next.called }, message, next.lostWords === null);
          else useWorkspace.getState().toast(`Could not save: ${message}`, "failed");
        },
        onArrived: (fresh, base) => arrived(next, fresh, base, false),
        onRecheck: () => {
          const said = !quiet;
          quiet = false;
          check(said);
        },
        onRecovered: (made, title) => {
          const ws = useWorkspace.getState();
          // The session goes on at the recovered page (it is still at the old path now): the tab follows it,
          // and typing kept under the old path goes, as it does for a rename.
          if (!kept) keepUnsaved(next.path, null);
          if (isOpen(session, next)) ws.followMoves(new Map([[next.path, made.meta.path]]));
          ws.noteChanged(made.meta);
          ws.toast(`“${title}” was moved or deleted outside KastenFlow while you typed; your text is in “${made.meta.title}”, and what you type next goes there`, {
            label: "Open",
            run: () => useWorkspace.getState().openPath(made.meta.path),
          });
        },
      });
      const keepTyping = kept ? () => {} : keepsTyping(() => next);
      const says = saveStates(() => next.path);
      /** Why it could not be saved, as it was last said; null once it is saved. */
      let told: string | null = null;
      states.set(next, says);
      session.current = next;
      /** Whether what is looked at again once everything is written came from the app itself, which is not told. */
      let quiet = false;
      const later = (said: boolean) => {
        quiet ||= !said;
        next.recheckWhenIdle();
        if (!said) void next.flush();
      };
      /** Takes in the file when it changed on disk, with the typing that waits. Where that cannot be, edits that wait are
       * saved first (the core joins them, or keeps a copy) and the file is looked at again then. `said`: the change came from
       * outside the app, which is told. `own`: the person made it, elsewhere in the app. */
      const check = (said = true, own = !said) => {
        passTyping(next);
        if (next.writing) return later(said);
        const on = next.currentHash;
        client.read(next.path).then(
          (fresh) => {
            if (session.current !== next || fresh.hash === next.currentHash) return;
            passTyping(next);
            if (next.writing) return later(said);
            // Saved while the file was read: what was read may be from before that.
            if (next.currentHash !== on) return check(said, own);
            // Only what the lists show changed (a property, a tag): the page goes on, on the file as it is now.
            if (next.shows(fresh) && next.adopt(fresh)) return;
            // An open editor takes in what differs, and the person goes on in it.
            if (arrived(next, fresh, next.savedText, own)) return;
            if (!takeIn(next, fresh)) {
              if (next.busy) return later(said);
              start(fresh, pageView(next));
            }
            if (said && !hidden.current) useWorkspace.getState().toast("This page changed outside KastenFlow, so it was updated");
          },
          () => {},
        );
      };
      look.current = () => check(false, false);
      forget.current?.();
      forget.current = registerPage(next, () => check(false), check);
      const { prefix, body } = splitFrontmatter(note.text);
      // What the file says already has no other version to be joined with.
      if (pending !== null && pending !== body) next.typedOn(base);
      if (pending !== null) next.editBody(pending);
      const title = retitled ?? left?.title ?? null;
      if (title !== null) next.rename(title);
      for (const [key, value] of left?.header ?? []) next.editHeader(key, value);
      setLoaded({ note, prefix, body: pending ?? body, version: ++version.current, keep });
      mark("open:loaded", note.meta.path);
      setError(null);
      failed.current = false;
      if (restored) useWorkspace.getState().toast(typedNow ? "What you typed here was not saved yet, so it was put back" : "Typing that wasn't saved when KastenFlow last closed was put back");
      // What was read before the click is shown at once, and compared with the file after.
      if (ahead) check(false);
    },
    [client, finish, takeIn],
  );

  /** Counts the pages asked for: a read that comes back for a page no longer wanted is dropped. */
  const wanted = useRef(0);
  // Before the page is painted: a page that was read ahead is there in the frame it is asked for.
  useLayoutEffect(() => {
    const mine = ++wanted.current;
    // A rename moved the open note, or its draft became it: the session
    // already follows it. Back from a page that could not be opened, it is put up again.
    if (!failed.current && session.current && nowAt(session.current.path) === nowAt(path)) return;
    setConflict(null);
    let cancelled = false;
    const stale = () => cancelled || wanted.current !== mine;
    // The page is read in the next frame, not at once: clicks inside one frame are one open of the last, so pages
    // clicked past are neither read nor built. The page that is open stays as it is (and keeps its own writes) until
    // the new one is there, and nothing older than the latest click is ever shown.
    const first = session.current === null;
    const closed = closing.get(path);
    const ahead = closed || leftOn(path) || editorSoon() ? null : takeAhead(client, path);
    if (ahead) {
      start(ahead, carriedView(path) ?? leftAt(tab, path), null, true);
      return () => void (cancelled = true);
    }
    const openNow = () => {
      if (stale()) return;
      mark("open:read", path);
      // A save of this page that failed is tried once more first: what it cannot write then, the page takes over.
      const before = closed ?? closing.get(path) ?? leftOn(path)?.flush();
      (before ? before.then(() => client.read(path)) : client.read(path)).then(
        async (note) => {
          mark("open:read-done", path);
          // The page that is open stays until an editor is ready for the new one, so that nothing empty is ever between them.
          const soon = editorSoon();
          if (soon) await soon.catch(() => {}); // The page's own editor tries again, and says what is wrong.
          if (!stale()) start(note, carriedView(path) ?? leftAt(tab, path));
        },
        (err: unknown) => {
          if (stale()) return;
          failed.current = true;
          setError(err instanceof Error ? err.message : String(err));
        },
      );
    };
    // The first page of a hook has no click before it to merge with: it opens at once.
    if (first) openNow();
    const cancelFrame = first ? null : onNextFrame(openNow);
    return () => {
      cancelled = true;
      cancelFrame?.();
    };
  }, [client, path, start, tab, round]);

  // A tab put away and kept ready keeps its page: the session goes on, with its editor and undo, and hears of changes on disk. What was
  // typed is written as the tab goes, and the file is looked at when it is back; a key pressed before that answer is merged like any other.
  useEffect(() => {
    if (hidden.current) look.current();
    hidden.current = false;
    return () => {
      hidden.current = true;
      const last = session.current;
      passTyping(last);
      // A page that is left for good writes and commits as it closes (below), in this same moment.
      queueMicrotask(() => {
        if (!last || retired.has(last)) return;
        void last.flush().then(() => {
          settleStats();
          // What cannot be committed now is with the next change.
          void client.commitEdits().catch(() => {});
        });
      });
    };
  }, [client]);

  // Really left: its tab is closed, or shows something else.
  useGone(() => {
    passTyping(session.current);
    forget.current?.();
    forget.current = null;
    finish(session.current, true);
  });

  // Save when the window goes to the background; pick up changes made on
  // disk while it was there.
  useEffect(() => {
    const writeNow = () => {
      passTyping(session.current);
      void session.current?.flush().then(() => settleStats());
      writeUnsavedNow();
    };
    // Another window taking the focus (Alt+Tab, a click on a second monitor) leaves the page visible: its typing is written all the same.
    const onBlur = writeNow;
    const onHide = () => {
      if (document.visibilityState === "hidden") writeNow();
    };
    const onFocus = () => look.current();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  /**
   * Shows the page as a note has it now, for what changed the note outside the editor (the panel, a restored version, a template).
   * `from` is the session of the page that asked: when its answer comes late, after the reader went to another page, it must not
   * put its note in place of the page that is open now, and a page that was put away takes no reload.
   */
  const reload = useCallback(
    (note: NoteFile, keep: PageView | null = null, from?: PageSession) => {
      const now = session.current;
      if (from && now && (nowAt(from.path) !== nowAt(now.path) || (now === from && retired.has(from)))) return;
      if (now && now === from && now.live) {
        passTyping(now);
        if (takeIn(now, note)) return;
      }
      start(note, keep);
    },
    [start, takeIn],
  );

  /** Reads the page again after it could not be opened. */
  const again = useCallback(() => setRound((n) => n + 1), []);

  /** Starts the page again where the reader is, on a text its editor could not take in place. */
  const restart = useCallback(
    (from: PageSession, body: string) => {
      if (session.current !== from) return;
      void client.read(from.path).then((note) => session.current === from && start(note, pageView(from), body), () => {});
    },
    [client, start],
  );

  return { loaded, restart, error, again, conflict, dismissConflict: () => setConflict(null), session, reload };
}
