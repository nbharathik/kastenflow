// An animation in a picture card of a whiteboard. It is a still like any picture until the card is picked, or pointed at for a
// moment, near enough to be read; it stands still again while something is moved or the board is far out. The board keeps its drags
// and its keys: the picture is touched only after a double click on the card, until the card is let go of or Escape is pressed.

import "../styles/animation.css";

import { useStore } from "@xyflow/react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { isFar, useBoardState } from "../context";

const VaultAnimation = lazy(() => import("../../../animations/VaultAnimation").then((m) => ({ default: m.VaultAnimation })));
const AnimationTools = lazy(() => import("../../../animations/Tools").then((m) => ({ default: m.AnimationTools })));

/** How long the pointer rests on a card before it lives: crossing the board wakes nothing. */
const REST_MS = 350;
/** What of the picture can be pressed without entering it. */
const OWN = ".ka-row, .ka-start";

export function AnimationPicture({ id, path, name, url, selected }: { id: string; path: string; name: string; url: string | null; selected: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const far = useStore(isFar);
  const alone = useBoardState((s) => s.alone === id);
  const moving = useBoardState((s) => s.moving);
  const hovered = useBoardState((s) => s.hovered === id);
  const picked = selected && alone;
  const [rested, setRested] = useState(false);
  const [inside, setInside] = useState(false);
  const panning = useBoardState((s) => s.viewMoving);
  /** Its still in the board's own colours, once it is near enough to be read; from then on it stays, so it goes on where it stood. */
  const [read, setRead] = useState(false);
  useEffect(() => {
    if (!hovered) return setRested(false);
    const timer = setTimeout(() => setRested(true), REST_MS);
    return () => clearTimeout(timer);
  }, [hovered]);
  useEffect(() => {
    if (!picked || far) setInside(false);
  }, [picked, far]);
  const alive = !far && !moving && (picked || rested);
  useEffect(() => {
    if (!far && !panning) setRead(true);
  }, [far, panning]);

  // Its buttons and its time line are pressed, not dragged: the board's drag listens on the card itself, so it is stopped before that.
  useEffect(() => {
    const own = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(OWN)) event.stopPropagation();
    };
    const el = box.current;
    el?.addEventListener("mousedown", own);
    el?.addEventListener("touchstart", own, { passive: true });
    return () => {
      el?.removeEventListener("mousedown", own);
      el?.removeEventListener("touchstart", own);
    };
  }, []);

  const enter = () => {
    setInside(true);
    // A menu gives the focus back to its button as it closes: the picture takes it after that.
    setTimeout(() => box.current?.querySelector<HTMLElement>(".ka")?.focus({ preventScroll: true }));
  };
  /** The board has the keys again. */
  const leave = () => {
    setInside(false);
    box.current?.closest<HTMLElement>(".kasten-board")?.focus({ preventScroll: true });
  };
  return (
    <div
      ref={box}
      className={`kasten-animation-card${inside ? " is-inside nodrag nopan" : ""}`}
      title={picked && !inside ? "Double-click to use it" : undefined}
      onDoubleClick={(event) => picked && !far && !(event.target as Element).closest(`${OWN}, button`) && enter()}
      onKeyDown={(event) => {
        // Inside it the keys are its own; the board's (Delete, arrows, letters) wait until it is left.
        if (!inside) return;
        event.stopPropagation();
        if (event.key === "Escape" && !document.fullscreenElement) leave();
      }}
    >
      {url && <img className="kasten-animation-card-still" src={url} alt={name} draggable={false} loading="lazy" decoding="async" />}
      {read && (
        <Suspense fallback={null}>
          <VaultAnimation path={path} still={!alive} onKey={({ key }) => key === "Escape" && leave()} />
        </Suspense>
      )}
      {picked && !far && !moving && (
        <Suspense fallback={null}>
          <AnimationTools path={path} actions={[{ label: "Use it here", onSelect: enter }]} className="kasten-animation-card-tools nodrag nopan" />
        </Suspense>
      )}
    </div>
  );
}
