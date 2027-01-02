import "./peek.css";

import { useEffect, useRef } from "react";

import { usePeek, type Peek } from "../../features/peek/store";
import { isStandaloneView, openKind } from "../../features/workspace/open-kind";
import { useWorkspace } from "../../features/workspace/store";
import { usePresence } from "../../lib/presence";
import { Modal } from "../../ui/Modal";
import { useKeysBack } from "./open-row";
import { PeekBar } from "./PeekBar";
import { PeekBody } from "./PeekBody";
import { SidePeek } from "./SidePeek";
import { useNeighboursReady } from "./use-peek";

/** How long a side peek slides out (the slow step, as in peek.css). */
const LEAVE_MS = 200;

/** A page shown beside the view it was picked in, which makes room for it,
 * or in the center as a dialog. Escape closes it; its bar opens it as a full
 * page, moves it, and goes along the list it was picked in. */
export function PagePeek() {
  const peek = usePeek((s) => s.peek);
  const growing = usePeek((s) => s.growing);
  // Closed, a side peek is there a moment longer: it slides out. One that became the full page is gone at once.
  const { present } = usePresence(peek !== null, LEAVE_MS);
  const last = useRef<{ peek: Peek; slides: boolean } | null>(null);
  if (peek) last.current = { peek, slides: peek.mode === "side" && !growing };
  const shown = peek ?? (present && last.current?.slides ? last.current.peek : null);
  if (!shown) return null;
  // A deck or a diagram is not shown in a peek: it opens as a tab of its own.
  if (isStandaloneView(openKind(shown.path))) return peek && <DeckInstead path={shown.path} />;
  return shown.mode === "center" ? <CenterPeek peek={shown} /> : <SidePeek peek={shown} closing={!peek} />;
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
  useNeighboursReady(peek.path);
  useKeysBack();
  return (
    <Modal label="Page peek" onClose={() => usePeek.getState().close()} className="kasten-peek-center">
      <PeekBar peek={peek} />
      <PeekBody path={peek.path} />
    </Modal>
  );
}
