// The open workspace: the vault client, its notes, where the window is and
// the way back. Every change to a note goes through the client, and so
// through kasten-core inside the app.

import { create } from "zustand";

import { exampleOpen } from "../../lib/example";
import { reportStartup } from "../../lib/api";
import { journalDayOf, journalOf, journalPath } from "../journal/day-path";
import { isDay, isoDay } from "../../lib/dates";
import { useShell } from "../../lib/store";
import { mark } from "../../lib/trace";
import type { NoteMeta, VaultClient } from "../../lib/vault/types";
import { isReviewPath } from "../review-screens/place";
import { isDraft } from "./drafts";
import { wayToOpen } from "./go-how";
import { atHome, homePage, isHomePath, withOwnHome } from "./home-page";
import { directoryOf } from "./links";
import { openKind } from "./open-kind";
import { opening, openingAgain, withoutFatal } from "./opening";
import { isProjectPage, opensChoice } from "./opens-in";
import { inOwnWindow } from "./own-page";
import { MAX_RECENT, saveRecent } from "./recent";
import { merged, patched, sameMeta, settledPresent, upserted } from "./note-list";
import { dropStats, holdStats } from "./note-stats";
import { isBeside, usePeek } from "../peek/store";
import { keepNotice, noticeOf, useNoticeLog, withNotice } from "./notices";
import { usePrefs } from "./prefs";
import { names } from "./saved";
import { derive, layoutSlice, readLayout } from "./store-layout";
import { noteActions } from "./store-notes";
import * as tabs from "./tabs";
import { findByTitle, noteAt, treeOf } from "./tree";
import { forgetTyped } from "./page/typed-spots";
import { forgetSteps, offered, type Say } from "./undo";
import { keepYesterday } from "./earlier";
import { homePins } from "../home/home-pins";
import { recentChoice } from "../home/recent-choice";
import { openedAt, openedNow } from "./opened-at";
import { worked } from "./worked";
import { openVaultWindow, ownShare, readLists } from "./vault-window";
import { withDrafts } from "./with-drafts";
import { withMarks } from "./with-marks";
import { withSaves } from "./with-saves";

export type { Place, ViewId } from "./tabs";
export type { OpenHow } from "./store-layout";
export { howFrom, howFromName, howFromView } from "./store-layout";

import type { WorkspaceState } from "./store-types";
import { isPagePath } from "../../lib/vault/note-name";
export type { Draft, Toast, WorkspaceState } from "./store-types";

/** Whether the journal `path` is in is there: the vault's always, a project's while the project is. */
const hasJournal = (path: string, notes: readonly NoteMeta[]): boolean => {
  const project = journalOf(path);
  return project === null || treeOf(notes).projectNote.has(project);
};

/** Whether `path` is a day of a journal, written in or not. A page of another kind under a day's name is the page it is. */
const isJournalDay = (path: string, notes: readonly NoteMeta[]): boolean =>
  journalDayOf(path) !== null && (noteAt(notes, path)?.kind ?? "journal") === "journal" && hasJournal(path, notes);

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
let nextToast = 1;

/** What keeps the lists the same on every computer, once it is loaded: not before the first screen. */
let desk: typeof import("./desk") | undefined;

export const useWorkspace = create<WorkspaceState>()((set, get, store) => {
  /** Runs a vault call, showing its error instead of throwing. `say` hears it where an undo runs the call (undo.ts); `again` is
   * offered beside it. */
  async function attempt<T>(run: (client: VaultClient) => Promise<T>, say: Say = get().toast, again?: () => unknown): Promise<T | null> {
    const { client } = get();
    if (!client) return null;
    try {
      return await run(client);
    } catch (err) {
      say(message(err), { failed: true, again });
      return null;
    }
  }

  /** Changes the window made to the note list, so a list asked for before
   * one of them is known to be out of date. */
  let edits = 0;

  /** The waiting counts of typed pages, taken into the list. */
  function takeStats(metas: NoteMeta[]) {
    let notes = get().notes;
    for (const meta of metas) notes = settledPresent(notes, meta);
    if (notes === get().notes) return;
    edits++;
    set({ notes });
  }

  /** A save's counts alone do not change the list (so nothing drawn from it
   * draws again for each one): the page's details show them from
   * note-stats.ts and the list takes them in when the typing pauses. */
  function upsert(meta: NoteMeta) {
    const notes = upserted(get().notes, meta);
    if (notes === get().notes) {
      const had = noteAt(notes, meta.path);
      if (had && !sameMeta(had, meta)) holdStats(meta, takeStats);
      return;
    }
    dropStats(meta.path);
    edits++;
    set({ notes });
  }

  const { apply, opened, actions } = layoutSlice(set as never, get);
  /** Home may be a page of the person's own (home-page.ts): known with the list of pages, and told by a change of it, here or on another computer. */
  const ownHome = (layout: tabs.Layout, notes: readonly NoteMeta[]) => {
    const next = withOwnHome(layout, notes);
    if (next !== layout) apply(next);
  };
  store.subscribe((now, was) => now.notes !== was.notes && now.ready && ownHome(now.layout, now.notes));
  const noteOps = noteActions(set, get, {
    attempt,
    upsert,
    apply,
    edited: () => {
      edits++;
    },
  });
  return {
    client: null,
    problem: null,
    choosing: false,
    ready: false,
    notes: [],
    ...derive(tabs.initialLayout()),
    stack: [],
    stackOpen: false,
    recent: [],
    navigated: false,
    toasts: [],
    ...actions,
    ...noteOps,

    async connect({ client: vault, problem, choose }) {
      // New pages are drafts until written in: the client makes them then,
      // and the tabs follow each to its page. What waits in an open page is
      // saved before anything else changes, moves or hands it on.
      const client = vault ? withMarks(withSaves(withDrafts(vault, { onMade: (draft, note) => void get().renamed(draft, { note, relinked: [] }), inside: (parent) => import("./as-project").then((m) => m.roomInside(parent)) }))) : null;
      // What could be undone belongs to the vault that was open.
      forgetSteps();
      forgetTyped();
      set({ client, problem: problem ?? null, choosing: Boolean(choose), ready: false });
      desk?.leaveDesk();
      // The list is asked for at once: the vault says its id meanwhile.
      const listed = client ? get().refresh() : null;
      const id = client ? await client.vaultId().catch(() => null) : null;
      if (get().client !== client) return;
      const { kept, fresh } = client ? openVaultWindow(client.label, id) : { kept: null, fresh: false };
      // What was worked on in it, for the first frame of Home.
      if (client) {
        worked();
        homePins();
        openedAt();
      }
      let leftOut: string[] = [];
      if (kept) {
        const { left, ...rest } = withoutFatal(kept, readLayout(kept));
        const { layout, stack, stackOpen } = rest;
        leftOut = left;
        opening(rest);
        // Someone may have gone somewhere while the vault was opening: that stays in front.
        set({ ...derive(get().navigated ? tabs.navigate(layout, get().place) : layout), stack, stackOpen, recent: names(kept.recent) });
        usePrefs.setState(readLists(kept));
      }
      if (client) recentChoice();
      // Choosing another vault starts again: marks of an earlier connection are not this start's time.
      performance.clearMarks?.("kasten:connected");
      performance.clearMarks?.("kasten:listed");
      performance.mark?.("kasten:connected");
      await listed;
      performance.mark?.("kasten:listed");
      if (kept) keepYesterday(get().layout, get().notes, true);
      ownHome(get().layout, get().notes);
      for (const path of leftOut) {
        const title = noteAt(get().notes, path)?.title ?? path;
        get().toast(`The window closed while it opened “${title}”, so it starts without it`, { label: "Try again", run: () => (openingAgain(path), get().openPath(path)) });
      }
      const lists = fresh ? ownShare(get().notes) : null;
      if (lists) usePrefs.getState().set(lists);
      if (client)
        void import("./desk").then((loaded) => {
          desk = loaded;
          // Another vault may have opened while it loaded.
          if (get().client === client) return desk.openDesk(client, get().toast);
        });
      if (client) reportStartup();
      // Tabs and stack cards for notes that are gone (deleted meanwhile) close.
      if (client) {
        const known = new Set(get().notes.map((n) => n.path));
        const openAtStart = new Set(tabs.openPaths(get().layout));
        const stack = get().stack.filter((p) => known.has(p));
        if (stack.length !== get().stack.length) set({ stack, stackOpen: get().stackOpen && stack.length > 0 });
        // Boards, decks, diagrams and PDFs are listed together, and after the window is ready: their tabs close
        // when their file is gone, and while the lists are on their way they stay open. A list that cannot
        // be read leaves its tabs open.
        void Promise.all([attempt((c) => c.boards()), attempt((c) => c.decks()), attempt((c) => c.diagrams()), attempt((c) => c.sources())]).then(([boards, decks, diagrams, sources]) => {
          if (get().client !== client) return;
          // A tag's database (`#tag`) stays open too.
          // So does a journal day, written in or not, and a review, which is a place and not a file.
          // Only what was open when the window began is judged: a page made meanwhile is not in these lists yet.
          const current = new Set(get().notes.map((n) => n.path));
          const kept = (path: string) =>
            !openAtStart.has(path) ||
            known.has(path) ||
            current.has(path) ||
            path.startsWith("#") ||
            isReviewPath(path, get().notes) ||
            isJournalDay(path, get().notes) ||
            (path.endsWith(".canvas") && (!boards || boards.some((b) => b.path === path))) ||
            (path.endsWith(".deck") && (!decks || decks.some((d) => d.path === path))) ||
            (path.endsWith(".drawio") && (!diagrams || diagrams.some((d) => d.path === path))) ||
            (/\.pdf$/i.test(path) && (!sources || sources.some((s) => s.path === path))) ||
            // What names no file of these kinds is a place in a view (the Inbox one note at a time, a collection): it is no page that went.
            (!/\.(md|markdown|canvas|deck|drawio|pdf)$/i.test(path) && hasJournal(path, get().notes));
          // Left out, with a pane that had nothing else: a row of Home tabs in their place would be tabs nobody opened.
          const layout = tabs.dropPlaces(get().layout, ({ path }) => path !== undefined && !kept(path));
          if (layout !== get().layout) apply(layout);
        });
      }
      set({ ready: true });
      // The very first time, open the guide when the vault has one, unless
      // the person went somewhere while the window was opening.
      // The example opens on Home, which shows it best.
      // Vaults made before the KastenFlow name have the guide by its old title.
      const welcome = findByTitle(get().notes, "Welcome to KastenFlow") ?? findByTitle(get().notes, "Welcome to Kasten");
      if (welcome && !exampleOpen() && !get().navigated && get().recent.length === 0 && get().place.view === "home") get().openPath(welcome.path);
    },

    async refresh() {
      // A list asked for before a page was made or trashed here would undo
      // that change, and close its tab: ask again.
      for (let tries = 1; ; tries++) {
        const before = edits;
        const fresh = await attempt((c) => c.list());
        if (!fresh) return;
        if (edits !== before && tries < 3) continue;
        const notes = merged(get().notes, fresh);
        dropStats();
        if (notes !== get().notes) set({ notes });
        return;
      }
    },

    async filesChanged(paths) {
      if (paths.length > 200 || paths.includes(".kasten/desk.json")) void desk?.followDesk();
      // A big change (a pull, a bulk edit) or a folder moved as a whole
      // (reported without its files) reloads everything at once.
      const folder = paths.some((p) => !/\.[a-z0-9]+$/i.test(p.slice(p.lastIndexOf("/") + 1)));
      if (paths.length > 200 || folder) return get().refresh();
      const wanted = paths.filter((p) => isPagePath(p));
      if (wanted.length === 0) return;
      const found = await attempt((c) => c.notesAt(wanted));
      if (!found) return;
      const notes = patched(get().notes, wanted, found);
      // A change made elsewhere brings its counts like a save does.
      for (const meta of found) {
        const had = noteAt(notes, meta.path);
        if (had && !sameMeta(had, meta)) holdStats(meta, takeStats);
      }
      if (notes === get().notes) return;
      edits++;
      set({ notes });
    },

    go(asked, how = "full") {
      if (!get().navigated) set({ navigated: true });
      // Home is a place like any view, also where it is a page of the person's own: only what is shown in the end is that page.
      const place = atHome(get().notes, asked);
      // A page's own window shows one place: a link is followed in it.
      if (inOwnWindow) return opened(tabs.navigate(get().layout, place), place);
      const { newTabs, peekMode } = usePrefs.getState();
      const { peek } = usePeek.getState();
      const { path } = asked;
      const home = homePage(get().notes);
      const way = wayToOpen(how, asked, {
        current: get().place,
        layout: get().layout,
        newTabs,
        peekMode,
        peekOpen: peek?.mode ?? null,
        beside: Boolean(path && isBeside(path)),
        chosen: path ? (opensChoice(get().notes, path)?.opens ?? null) : null,
        project: Boolean(path && isProjectPage(get().notes, path)),
        home: home ? { view: "page", path: home.path } : undefined,
      });
      // Another row of the list beside is one more look along it: Back closes the peek rather than going through every row.
      if ("peek" in way) return usePeek.getState().open(path!, way.peek ?? undefined, { along: how === "peek-side" && Boolean(path && isBeside(path)) });
      if (way.how === "tab") return get().openTab(place);
      if (way.how === "split") return get().splitRight(place);
      if (way.how === "right") return get().openRight(place);
      if (way.how === "stack" && place.path) return get().openInStack(place.path);
      opened(tabs.navigate(get().layout, place), place);
    },

    recentVisit(place) {
      if (!place.path || place.path.startsWith("#") || isDraft(place.path) || isHomePath(get().notes, place.path)) return;
      const recent = [place.path, ...get().recent.filter((p) => p !== place.path)].slice(0, MAX_RECENT);
      saveRecent(recent);
      openedNow(place.path);
      set({ recent });
    },

    openPath(path, how) {
      mark("open:wanted", path);
      // A journal day opens in its journal, beside the other days.
      const kind = openKind(path);
      get().go({ view: kind === "page" && isJournalDay(path, get().notes) ? "journal" : kind, path }, how);
    },

    async openTitle(title, how) {
      const target = title.trim();
      if (isDay(target)) return get().openJournal(target, how);
      const found = directoryOf(get().notes).resolve(target, { path: "", project: null });
      if (found && "note" in found) return get().openPath(found.note.path, how);
      // Several pages have the title: the palette lists them, each with where it lives.
      if (found) return useShell.getState().setPalette(true, target);
      get().toast(`No page called “${target}” yet`, { label: "Create it", run: () => void get().create({ kind: "page", title: target }) });
    },

    async openJournal(date = isoDay(new Date()), how) {
      // The page is made on writing, not on looking (JournalView).
      get().go({ view: "journal", path: journalPath(date) }, how);
    },

    toast(text, how) {
      const notice = noticeOf(nextToast++, text, how, Date.now());
      const asked = notice.action;
      // Its Undo is also what Ctrl+Z takes back (undo.ts).
      if (asked) Object.assign(notice, offered(text, asked));
      // What is still going on says how it ended in a notice of its own.
      if (!notice.busy) keepNotice(notice);
      // The Toasts overlay dismisses it after a while (overlays/Toasts.tsx).
      const { shown, pushedOut } = withNotice(get().toasts, notice);
      set({ toasts: shown });
      if (pushedOut.some((t) => t.failed)) useNoticeLog.setState({ missed: true });
    },

    dismiss(id) {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    },
  };
});

/** The note at `path` in the current list, if any. */
export const useNote = (path: string | undefined) => useWorkspace((s) => (path ? noteAt(s.notes, path) : undefined));
