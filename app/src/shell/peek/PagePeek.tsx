import "./peek.css";

import { useEffect } from "react";

import { usePeek, type Peek } from "../../features/peek/store";
import { isStandaloneView, openKind } from "../../features/workspace/open-kind";
import { useWorkspace } from "../../features/workspace/store";
import { Modal } from "../../ui/Modal";
import { useKeysBack } from "./open-row";
import { PeekBar } from "./PeekBar";
import { PeekBody } from "./PeekBody";
import { SidePeek } from "./SidePeek";
import { useNeighboursReady, usePeekTitle } from "./use-peek";

/** A page shown beside the view it was picked in, which makes room for it,
 * or in the center as a dialog. Escape closes it; its bar opens it as a full
 * page, moves it, and goes along the list it was picked in. */
export function PagePeek() {
  const peek = usePeek((s) => s.peek);
  if (!peek) return null;
  // A deck or a diagram is not shown in a peek: it opens as a tab of its own.
  if (isStandaloneView(openKind(peek.path))) return <DeckInstead path={peek.path} />;
  return peek.mode === "center" ? <CenterPeek peek={peek} /> : <SidePeek peek={peek} />;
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
  const { away, onScroll } = usePeekTitle(peek.path);
  useNeighboursReady(peek.path);
  useKeysBack();
  return (
    <Modal label="Page peek" onClose={() => usePeek.getState().close()} className="kasten-peek-center">
      <PeekBar peek={peek} titleAway={away} />
      <PeekBody path={peek.path} onScroll={onScroll} />
    </Modal>
  );
}
