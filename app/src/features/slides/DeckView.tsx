import { SlidesEditor, type EditorSession } from "@kasten-slides/react";
import { useEffect, useMemo, useRef, useState } from "react";

import { useGone } from "../../lib/use-kept";
import { useOverWindow } from "../../lib/use-over-window";
import { ErrorState } from "../../ui/States";
import { usePaneId } from "../workspace/pane-context";
import { HiddenMark } from "../hidden-from-ai/HiddenMark";
import { hiddenItem } from "../hidden-from-ai/switch";
import { registerWriter } from "../workspace/page/open-page";
import { keepUnsaved } from "../workspace/page/unsaved";
import { useWorkspace } from "../workspace/store";
import { useDeckFocus } from "./deck-focus";
import { DeckOpening } from "./DeckOpening";
import { showDeckSaving } from "./deck-saving";
import { noteStage } from "./deck-stage";
import { addLiveDeck, deckUi, keepDeckUi, leftAt } from "./deck-ui";
import { onDeckFiles } from "./events";
import { InsertSlidesHost } from "./find/InsertSlidesHost";
import { noteOpenDeck } from "./find/open-decks";
import { deckTitle, useDecks } from "./store";
import { type KastenHost, kastenHost } from "./kasten-host";
import { PagePickerHost } from "./PagePicker";
import { DECK_ACTIONS } from "./deck-actions";
import { inOwnWindow } from "../workspace/own-window";
import "./slides.css";

/** The slide the deck was left at may be gone since (taken out elsewhere, or by a sync): the one now nearest to its place is shown, and that is said. */
function goNear(path: string, session: { deck: { slides: readonly { id: string }[] }; goTo(id: string): void }, say: (message: string) => void): void {
  const left = leftAt(path);
  if (!left) return;
  const { slides } = session.deck;
  if (slides.some(({ id }) => id === left.slide)) return;
  const near = slides[Math.min(left.at, slides.length - 1)];
  if (!near) return;
  session.goTo(near.id);
  say("The slide you were on is gone; this is the nearest one");
}

type Loaded = { status: "failed"; message: string } | { status: "ready"; text: string; host: KastenHost };

/** In a window of its own a deck is edited and exported; the show and its displays belong to the main window. */
const ALONE_ACTIONS = { ...DECK_ACTIONS, present: undefined };

/** A deck open in a tab: the editor on the file, saving through the vault. */
export function DeckView({ path }: { path: string }) {
  const client = useWorkspace((s) => s.client)!;
  const toast = useWorkspace((s) => s.toast);
  // Bumped by "Try again" to read the file once more.
  const [attempt, setTry] = useState(0);
  // What is open: this file, at this try. What was read for another is not shown for it.
  const wanted = useMemo(() => ({ client, path, attempt }), [client, path, attempt]);
  const [read, setRead] = useState<{ of: object; loaded: Loaded } | null>(null);
  const loaded = read?.of === wanted ? read.loaded : null;
  const editing = useRef<{ session: EditorSession; of: object } | null>(null);
  // Quit, restart, a vault switch, a backup or a restore write the open pages first: the deck's waiting changes go with them, also while its tab is hidden.
  // For as long, it can be asked for its assistant, and its tab says how the saving goes.
  const forget = useRef<(() => void)[]>([]);
  const forgetEditor = () => forget.current.splice(0).forEach((each) => each());
  useGone(forgetEditor);
  const pane = usePaneId();
  // The deck has the keys when it is shown and whenever its pane comes back into use, so Delete, Undo, Copy and Paste work without a click.
  const { autoFocus, focusKey, routeOrphanKeys } = useDeckFocus(path);

  // Read once: a tab shown again still has the deck in its editor, with its undo and what is not saved yet.
  const ready = loaded?.status === "ready";
  useEffect(() => {
    if (ready) return;
    let live = true;
    client.deck(path).then(
      (file) => live && setRead({ of: wanted, loaded: { status: "ready", text: file.text, host: kastenHost(client, path, file.hash, (message, how) => toast(message, how)) } }),
      (err: unknown) => live && setRead({ of: wanted, loaded: { status: "failed", message: err instanceof Error ? err.message : String(err) } }),
    );
    return () => {
      live = false;
    };
  }, [client, path, toast, wanted, ready]);

  // The file changed outside the editor: an agent, another window, a sync.
  // A read that comes back after the tab moved to another deck, or after a newer read, is dropped: it would put one deck's text in
  // another's editor, or older text over newer.
  useEffect(() => {
    let live = true;
    let seq = 0;
    const check = () => {
      const ticket = ++seq;
      const host = loaded?.status === "ready" ? loaded.host : null;
      const base = host?.baseHash;
      void client.deck(path).then(
        (file) => {
          if (!live || ticket !== seq) return;
          // The editor saved while the file was read: what was read may be older than its own save, so the file is read again.
          if (host && host.baseHash !== base) check();
          else editing.current?.session.receive(file.text);
        },
        () => {},
      );
    };
    // Shown again: nobody listened while the tab was hidden. What the editor still has to write goes first, so that the file as it was before
    // is not taken for a change. An editor that has lost its session starts over from the file.
    const kept = editing.current?.of === wanted ? editing.current.session : null;
    if (kept?.ended) setTry((n) => n + 1);
    else if (kept) void kept.flush().then(check);
    const stop = onDeckFiles((paths) => void (paths.includes(path) && check()));
    return () => {
      live = false;
      stop();
    };
  }, [client, path, wanted, loaded]);

  // One object for as long as the deck is open: the mark draws itself, and the menu asks for its rows as it opens.
  const actions = useMemo(
    () => ({
      ...(inOwnWindow ? ALONE_ACTIONS : DECK_ACTIONS),
      titleMark: <HiddenMark path={path} className="mx-1" />,
      fileItems: () => {
        const { label, hint, onSelect } = hiddenItem(path, deckTitle(useDecks.getState().list, path));
        return [{ id: "host.hide-from-ai", label, description: hint, icon: label === "Hide from AI" ? ("eye-off" as const) : ("eye" as const), run: onSelect }];
      },
    }),
    [path],
  );
  const title = useDecks((s) => deckTitle(s.list, path));

  // Where the slide stands is measured in the next frame, when the editor is laid out.
  const box = useRef<HTMLDivElement>(null);
  const [fullScreen, setFullScreen] = useState(false);
  useOverWindow(box, fullScreen);
  const measure = () => void requestAnimationFrame(() => noteStage(path, box.current));

  if (!loaded) {
    return (
      <div className="ks-host h-full">
        <div className="ks-editor">
          <DeckOpening path={path} />
        </div>
      </div>
    );
  }
  if (loaded.status === "failed") {
    return (
      <ErrorState title="This deck could not be opened." message={loaded.message} onRetry={() => setTry((n) => n + 1)} />
    );
  }
  return (
    <div ref={box} className="ks-host h-full">
      <h1 className="sr-only">{title}</h1>
      <SlidesEditor
        key={path}
        opening={<DeckOpening path={path} text={loaded.text} />}
        text={loaded.text}
        host={loaded.host}
        actions={actions}
        autoFocus={autoFocus}
        focusKey={focusKey}
        routeOrphanKeys={routeOrphanKeys}
        // The window as it was left (panel, slide, picks, filmstrip), so a tab whose view was put away opens as it was.
        initialUi={deckUi(path)}
        onUiChange={(snapshot) => {
          const slides = editing.current?.session.deck.slides;
          const at = slides?.findIndex((slide) => slide.id === snapshot.slideId) ?? -1;
          keepDeckUi(path, snapshot, at < 0 ? undefined : at);
          measure();
        }}
        onError={(message) => toast(message, "failed")}
        onSession={(session, ui) => {
          editing.current = session ? { session, of: wanted } : null;
          forgetEditor();
          if (session) {
            goNear(path, session, toast);
            forget.current.push(
              // The editor keeps what is not saved itself and offers it when the deck is opened again: it needs no words kept, only to be named.
              registerWriter({ file: () => ({ path, title: deckTitle(useDecks.getState().list, path) }), flush: () => session.flush(), unsaved: () => session.unsaved, words: () => "" }),
              showDeckSaving(path, session),
              noteOpenDeck(path, session),
            );
            keepUnsaved(path, null);
            measure();
          }
          if (ui) {
            const follow = () => setFullScreen(ui.state.fullScreen);
            follow();
            forget.current.push(addLiveDeck(path, pane, ui, (id) => session?.goTo(id)), ui.subscribe(follow));
          }
          // Browser checks and scripts reach the editor through this, in development builds and in the preview with sample data.
          if (import.meta.env.DEV || new URLSearchParams(location.search).has("samples")) Object.assign(window, { __ks: session && ui ? { session, ui, host: loaded.host } : undefined });
        }}
      />
      {/* Insert → Page…: the editor asks the host which page, and this is where the person answers. */}
      <PagePickerHost />
      <InsertSlidesHost path={path} />
    </div>
  );
}
