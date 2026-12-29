// "Changed on two computers": the page as each of them has it, and a choice at
// each place where they differ. Nothing is written before "Use this", which is
// one step in the history that Undo takes back. What was chosen is kept while
// the window is open, so the dialog can be left to go and look at something.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { say } from "../../lib/say";
import { useNarrow } from "../../lib/use-narrow";
import type { ClashItem, ClashSide, ClashView } from "../../lib/vault/sync-types";
import { Button, IconButton } from "../../ui/Button";
import { Kbd } from "../../ui/Kbd";
import { Modal } from "../../ui/Modal";
import { EmptyState, ErrorState } from "../../ui/States";
import { Wait } from "../../ui/Wait";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { undoCommitted } from "../workspace/undo";
import { errorWords, readClash, settleClash, showAsTheyAre } from "./api";
import { answerOf, chooseAll, leftIn, leftWords, placesOf, sameEverywhere, stillFit, type Choices } from "./choices";
import { closeClash, useClashView } from "./open";
import { Places, SideChoice } from "./Places";
import { dropClash, keepChoices, loadClashes, refreshClashes, useClashes } from "./store";

const WHAT = "Changed on two computers";
/** The dialog's own width while the window is 900 px wide: under it the two versions stand one over the other. */
const NARROW = 852;
const NOTHING: Choices = {};

const goTo = (item: ClashItem) => useClashView.setState({ copy: item.copy });

/** The one after `copy` on the list, from the start again after the last. */
function nextOf(copy: string): ClashItem | undefined {
  const list = useClashes.getState().list ?? [];
  const at = list.findIndex((item) => item.copy === copy);
  return [...list.slice(at + 1), ...list.slice(0, Math.max(0, at))].find((item) => item.copy !== copy);
}

export default function ClashDialog() {
  const asked = useClashView((s) => s.copy);
  const list = useClashes((s) => s.list);
  const title = useClashes((s) => (asked === null ? undefined : s.byPath.get(asked)?.title));
  const [problem, setProblem] = useState<string | null>(null);
  const load = useCallback(() => {
    setProblem(null);
    loadClashes().catch((err: unknown) => setProblem(errorWords(err)));
  }, []);
  useEffect(load, [load]);
  // Asked for none in particular: it starts with the first, and stays with it whatever the list becomes.
  const first = list?.[0];
  useEffect(() => {
    if (asked === null && first) goTo(first);
  }, [asked, first]);

  return (
    <Modal label={title ? `“${title}”, changed on two computers` : WHAT} onClose={closeClash} className="kasten-clash">
      {asked !== null ? (
        <OneClash key={asked} copy={asked} />
      ) : (
        <Plain>
          {first ? null : problem !== null ? <ErrorState title="Could not look for changed pages" message={problem} onRetry={load} /> : list ? <EmptyState icon="check" title="No page was changed on two computers" action={{ label: "Close", run: closeClash }} /> : <Wait label="Looking for changed pages" />}
        </Plain>
      )}
    </Modal>
  );
}

/** The dialog with no two versions to show. */
function Plain({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <>
      <Head title={title} />
      <div className="kasten-clash-body">{children}</div>
    </>
  );
}

function Head({ title, more = 0, children }: { title?: string; more?: number; children?: ReactNode }) {
  return (
    <header className="kasten-clash-top">
      <div className="kasten-clash-title">
        <h2 title={title}>{title ?? WHAT}</h2>
        {title && (
          <p>
            {WHAT}
            {more > 0 && ` · ${more} more ${more === 1 ? "page" : "pages"}`}
          </p>
        )}
      </div>
      {children}
      <IconButton icon="close" label="Close" onClick={closeClash} />
    </header>
  );
}

type Loaded = { state: "reading" } | { state: "failed"; why: string } | { state: "gone" } | { state: "ready"; view: ClashView };
type News = { text: string; bad: boolean } | null;

const CHANGED = "This page changed in the meantime. What you chose is kept where it still fits.";

function OneClash({ copy }: { copy: string }) {
  const known = useClashes((s) => s.byPath.get(copy));
  const more = useClashes((s) => (s.list ?? []).filter((item) => item.copy !== copy).length);
  const [loaded, setLoaded] = useState<Loaded>({ state: "reading" });
  const live = useRef(true);

  /** Why it could not be read: it may be settled by now, here or on the other computer. */
  const notRead = useCallback(
    async (err: unknown) => {
      const listed = await loadClashes().then(
        () => useClashes.getState().byPath.has(copy),
        () => true,
      );
      if (live.current) setLoaded(listed ? { state: "failed", why: errorWords(err) } : { state: "gone" });
    },
    [copy],
  );
  const read = useCallback(() => {
    setLoaded({ state: "reading" });
    readClash(copy, useClashes.getState().byPath.get(copy)?.path).then((view) => live.current && setLoaded({ state: "ready", view }), notRead);
  }, [copy, notRead]);
  useEffect(() => {
    live.current = true;
    read();
    return () => {
      live.current = false;
    };
  }, [read]);

  if (loaded.state === "ready") return <Choosing view={loaded.view} more={more} onView={(view) => live.current && setLoaded({ state: "ready", view })} onNotRead={notRead} />;
  const next = nextOf(copy);
  return (
    <Plain title={known?.title}>
      {loaded.state === "reading" ? (
        <Wait label="Reading both versions" />
      ) : loaded.state === "failed" ? (
        <ErrorState title="Could not read both versions" message={loaded.why} onRetry={read} />
      ) : (
        <EmptyState icon="check" title="This page has one version now" action={next ? { label: "Next page", run: () => goTo(next) } : { label: "Close", run: closeClash }} />
      )}
    </Plain>
  );
}

interface ChoosingProps {
  view: ClashView;
  more: number;
  onView(view: ClashView): void;
  onNotRead(err: unknown): Promise<void>;
}

/** The window after a choice was written: tabs on the copy show the page it became part of. */
function follow(view: ClashView, path: string, bothStay: boolean): void {
  dropClash(view.copy);
  if (!bothStay) useWorkspace.getState().followMoves(new Map([[view.copy, path]]));
  // What cannot be read now is read at the next change on disk.
  showAsTheyAre([path, view.copy]).catch(() => {});
  refreshClashes();
}

function Choosing({ view, more, onView, onNotRead }: ChoosingProps) {
  const { copy, title } = view;
  const root = useRef<HTMLDivElement>(null);
  const narrow = useNarrow(root, NARROW);
  const places = useMemo(() => placesOf(view), [view]);
  const choices = useClashes((s) => s.chosen[copy]) ?? NOTHING;
  const [current, setCurrent] = useState(() => Math.max(0, places.findIndex((place) => !choices[place.key])));
  const [busy, setBusy] = useState(false);
  const [news, setNews] = useState<News>(null);
  const left = leftIn(places, choices);
  const at = Math.min(current, places.length - 1);

  const keep = (next: Choices) => {
    keepChoices(copy, next);
    setNews(null);
    const open = leftIn(places, next);
    say(open > 0 ? leftWords(open) : "All chosen", { about: "clash" });
  };
  const choose = (index: number, side: ClashSide) => {
    const place = places[index];
    if (busy || !place) return;
    if (side === "both" && !place.both) return say("Both cannot be kept here", { about: "clash" });
    keep({ ...choices, [place.key]: side });
  };

  const settle = async () => {
    const answer = answerOf(places, choices);
    if (!answer || busy) return;
    setBusy(true);
    setNews(null);
    try {
      const done = await settleClash(view, answer);
      const next = nextOf(copy);
      follow(view, done.path, view.kind === "file" && answer[0] === "both");
      const then = async () => {
        refreshClashes();
        await showAsTheyAre([done.path, copy]);
        await (await import("../workspace/reload")).reloadLists();
      };
      useWorkspace.getState().toast(`Settled “${title}”`, undoCommitted(done.commit, { said: `“${title}” has both versions again`, then }));
      if (next) goTo(next);
      else closeClash();
    } catch (err) {
      try {
        const fresh = await readClash(copy, view.path);
        if (fresh.mineHash === view.mineHash && fresh.theirsHash === view.theirsHash) return setNews({ text: errorWords(err), bad: true });
        keepChoices(copy, stillFit(placesOf(fresh), choices));
        onView(fresh);
        setNews({ text: CHANGED, bad: false });
      } catch (again) {
        await onNotRead(again);
      }
    } finally {
      setBusy(false);
    }
  };

  const step = (by: number) => {
    const to = Math.max(0, Math.min(at + by, places.length - 1));
    setCurrent(to);
    focusPlace(root.current, to);
  };

  const keys = useRef<(event: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    keys.current = (event) => {
      const target = event.target as Node | null;
      // Only the dialog's keys: those pressed in it, or with the focus nowhere.
      if (event.defaultPrevented || event.isComposing || (target !== document.body && !root.current?.closest('[aria-modal="true"]')?.contains(target))) return;
      const act = keyAct(event, usePrefs.getState().singleKeys);
      if (!act) return;
      event.preventDefault();
      if (act === "use") void settle();
      else if (typeof act === "number") step(act);
      else choose(at, act);
    };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => keys.current(event);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  // The keys start at the first place that is open.
  const start = useRef(at);
  useEffect(() => {
    focusPlace(root.current, start.current);
  }, []);

  const next = more > 0 ? nextOf(copy) : undefined;
  return (
    <div ref={root} className="flex min-h-0 flex-1 flex-col">
      <Head title={title} more={more}>
        {places.length > 1 && <SideChoice label="Keep everywhere" value={sameEverywhere(places, choices)} onChange={(side) => !busy && keep(chooseAll(places, choices, side))} />}
      </Head>
      <div className="kasten-clash-body">
        <Places
          view={view}
          places={places}
          choices={choices}
          current={at}
          narrow={narrow}
          onCurrent={setCurrent}
          onChoose={choose}
          onOpen={(path) => {
            closeClash();
            useWorkspace.getState().openPath(path, "tab");
          }}
        />
      </div>
      <footer className="kasten-clash-foot">
        {news ? (
          <p role={news.bad ? "alert" : "status"} className={`kasten-clash-says ${news.bad ? "is-bad" : "is-news"}`}>
            {news.text}
          </p>
        ) : (
          <p className="kasten-clash-says" aria-hidden="true">
            {places.length > 1 && "↑ ↓ move · "}1 mine · 2 theirs · 3 both
          </p>
        )}
        {next && (
          <Button tone="quiet" onClick={() => goTo(next)}>
            Next page
          </Button>
        )}
        <Button tone={left > 0 ? "secondary" : "primary"} aria-keyshortcuts="Control+Enter Meta+Enter" disabled={left > 0 || busy} onClick={() => void settle()}>
          {left > 0 ? leftWords(left) : "Use this"}
          {left === 0 && <Kbd keys="Mod+Enter" />}
        </Button>
      </footer>
    </div>
  );
}

function focusPlace(root: HTMLElement | null, index: number): void {
  const place = root?.querySelector<HTMLElement>(`[data-place="${index}"]`);
  place?.focus({ preventScroll: true });
  place?.scrollIntoView?.({ block: "nearest" });
}

const STEPS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, j: 1, k: -1 };
const CHOICES: Record<string, ClashSide> = { 1: "mine", 2: "theirs", 3: "both", m: "mine", t: "theirs", b: "both" };

/** What a key does here: a step, a choice, or using what was chosen. Letters only while single letters act in lists. */
function keyAct(event: KeyboardEvent, letters: boolean): number | ClashSide | "use" | null {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key === "Enter") return event.repeat ? null : "use";
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (!letters && /^[a-z]$/.test(key)) return null;
  return STEPS[key] ?? (event.repeat ? null : (CHOICES[key] ?? null));
}
