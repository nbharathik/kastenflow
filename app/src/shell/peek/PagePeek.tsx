import "./peek.css";

import { useEffect, useRef } from "react";

import { usePeek, type Peek } from "../../features/peek/store";
import { isStandaloneView, openKind } from "../../features/workspace/open-kind";
import { useWorkspace } from "../../features/workspace/store";
import { usePresence } from "../../lib/presence";
import { ROOM_MS, useSidePanel } from "../../lib/room-glide";
import { Modal } from "../../ui/Modal";
import { backToRow } from "./open-row";
import { PeekBar } from "./PeekBar";
import { PeekBody } from "./PeekBody";
import { SidePeek } from "./SidePeek";
import { useNeighboursReady, usePeekTitle } from "./use-peek";

/** What the side peek stands in, with the panes it takes its room from (AppShell). */
const room = () => document.querySelector<HTMLElement>("[data-peek-room]");
const sidePeek = () => document.querySelector<HTMLElement>(".kasten-peek-side.is-beside");

/** A page shown beside the view it was picked in, which makes room for it,
 * or in the center as a dialog. Escape closes it; its bar opens it as a full
 * page, moves it, and goes along the list it was picked in. */
export function PagePeek() {
  const peek = usePeek((s) => s.peek);
  const growing = usePeek((s) => s.growing);
  // A side peek stays, sliding out, for a moment after it is closed; one that became the full page is gone at once.
  const { present, state } = usePresence(Boolean(peek), ROOM_MS);
  const last = useRef<{ peek: Peek; grew: boolean } | null>(null);
  if (peek) last.current = { peek, grew: growing };
  const leaving = !peek && present && last.current?.peek.mode === "side" && !last.current.grew ? last.current.peek : null;
  const shown = peek ?? leaving;
  // The view glides aside for it and back. The full page it became has a motion of its own (grow.ts).
  useSidePanel(() => (!peek && last.current?.grew ? null : room()), sidePeek, peek?.mode === "side", true);
  if (!shown) return null;
  // A deck or a diagram is not shown in a peek: it opens as a tab of its own.
  if (peek && isStandaloneView(openKind(peek.path))) return <DeckInstead path={peek.path} />;
  return shown.mode === "center" ? <CenterPeek peek={shown} /> : <SidePeek peek={shown} state={state} growing={growing} />;
}

/** Where a peek at a deck ends up, should anything ask for one: a full tab. */
function DeckInstead({ path }: { path: string }) {
  useEffect(() => {
    usePeek.getState().close();
    useWorkspace.getState().openPath(path, "tab");
  }, [path]);
  return null;
}

function CenterPeek({ peek }: { peek: Peek }) {
  const row = usePeek((s) => s.row);
  const lastRow = useRef(row);
  if (row !== null) lastRow.current = row;
  const { away, onScroll } = usePeekTitle(peek.path);
  useNeighboursReady(peek.path);
  // Closed, it gives the keys back itself where it was opened from; what it was opened from may be gone, such as the side peek it was.
  useEffect(
    () => () => {
      const { row } = usePeek.getState();
      const from = lastRow.current;
      if (row === null) requestAnimationFrame(() => backToRow(from));
    },
    [],
  );
  return (
    <Modal label="Page peek" onClose={() => usePeek.getState().close()} className="kasten-peek-center">
      <PeekBar peek={peek} titleAway={away} />
      <PeekBody path={peek.path} onScroll={onScroll} />
    </Modal>
  );
}
