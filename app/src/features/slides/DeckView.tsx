import { SlidesEditor, type EditorSession, type EditorUi } from "@kasten-slides/react";
import { useEffect, useRef, useState } from "react";

import { ErrorState } from "../../ui/States";
import { Wait } from "../../ui/Wait";
import { registerWriter } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";
import { useDeckFocus } from "./deck-focus";
import { deckUi, keepDeckUi, setLiveDeck } from "./deck-ui";
import { onDeckFiles } from "./events";
import { deckTitle, useDecks } from "./store";
import { type KastenHost, kastenHost } from "./kasten-host";
import { PagePickerHost } from "./PagePicker";
import { DECK_ACTIONS } from "./deck-actions";
import "./slides.css";

type Loaded = { status: "loading" } | { status: "failed"; message: string } | { status: "ready"; text: string; host: KastenHost };

/** A deck open in a tab: the editor on the file, saving through the vault. */
export function DeckView({ path }: { path: string }) {
  const client = useWorkspace((s) => s.client)!;
  const toast = useWorkspace((s) => s.toast);
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  // Bumped by "Try again" to read the file once more.
  const [attempt, setTry] = useState(0);
  const editing = useRef<{ session: EditorSession; ui: EditorUi } | null>(null);
  // Quit, restart, a vault switch, a backup or a restore write the open pages first: the deck's waiting changes go with them.
  const forgetWriter = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      forgetWriter.current?.();
      forgetWriter.current = null;
    },
    [],
  );
  // The deck has the keys when it is shown and whenever its pane comes back into use, so Delete, Undo, Copy and Paste work without a click.
  const { autoFocus, focusKey, routeOrphanKeys } = useDeckFocus(path);

  useEffect(() => {
    let live = true;
    setLoaded({ status: "loading" });
    client.deck(path).then(
      (file) => live && setLoaded({ status: "ready", text: file.text, host: kastenHost(client, path, file.hash, (message) => toast(message)) }),
      (err: unknown) => live && setLoaded({ status: "failed", message: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      live = false;
    };
  }, [client, path, toast, attempt]);

  // The file changed outside the editor: an agent, another window, a sync.
  // A read that comes back after the tab moved to another deck, or after a newer read, is dropped: it would put one deck's text in
  // another's editor, or older text over newer.
  useEffect(() => {
    let live = true;
    let seq = 0;
    const stop = onDeckFiles((paths) => {
      if (!paths.includes(path)) return;
      const ticket = ++seq;
      void client.deck(path).then(
        (file) => {
          if (live && ticket === seq) editing.current?.session.receive(file.text);
        },
        () => {},
      );
    });
    return () => {
      live = false;
      stop();
    };
  }, [client, path]);

  if (loaded.status === "loading") return <Wait view label="Opening the deck" />;
  if (loaded.status === "failed") {
    return (
      <ErrorState title="This deck could not be opened." message={loaded.message} onRetry={() => setTry((n) => n + 1)} />
    );
  }
  return (
    <div className="ks-host h-full">
      <SlidesEditor
        key={path}
        text={loaded.text}
        host={loaded.host}
        actions={DECK_ACTIONS}
        autoFocus={autoFocus}
        focusKey={focusKey}
        routeOrphanKeys={routeOrphanKeys}
        // The window as it was left (panel, slide, picks, filmstrip), so a tab whose view was put away opens as it was.
        initialUi={deckUi(path)}
        onUiChange={(snapshot) => keepDeckUi(path, snapshot)}
        onError={(message) => toast(message)}
        onSession={(session, ui) => {
          editing.current = session && ui ? { session, ui } : null;
          forgetWriter.current?.();
          forgetWriter.current = session
            ? registerWriter({ file: () => ({ path, title: deckTitle(useDecks.getState().list, path) }), flush: () => session.flush(), unsaved: () => session.unsaved })
            : null;
          setLiveDeck(path, ui);
          // Browser checks and scripts reach the editor through this, in development builds and in the preview with sample data.
          if (import.meta.env.DEV || new URLSearchParams(location.search).has("samples")) Object.assign(window, { __ks: session && ui ? { session, ui, host: loaded.host } : undefined });
        }}
      />
      {/* Insert → Page…: the editor asks the host which page, and this is where the person answers. */}
      <PagePickerHost />
    </div>
  );
}
