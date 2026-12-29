import { type FocusEvent, type JSX, type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useId, useRef, useSyncExternalStore } from "react";

import type { EditorSession } from "../session/session.ts";
import type { Look } from "./draft.ts";
import { type Trier, trierOf } from "./trier.ts";

export interface TryLook {
  /** For the option called `id`. */
  option(id: string): { onPointerEnter(event: PointerEvent): void; onFocus(): void };
  /** For the list round the options. `walk` moves the focus on a key (`walkOptions`). */
  list(walk?: (event: KeyboardEvent<HTMLElement>) => void): {
    onPointerMove(event: PointerEvent): void;
    onPointerLeave(): void;
    onBlur(event: FocusEvent<HTMLElement>): void;
    onKeyDown(event: KeyboardEvent<HTMLElement>): void;
  };
  /** What a screen reader hears. It goes beside the list, not in it. */
  said: ReactNode;
}

/** Tells a screen reader which look the keys reached. */
function Said({ trier, owner }: { trier: Trier; owner: string }): JSX.Element {
  const read = () => trier.saidIn(owner);
  return (
    <span className="ks-canvas-live" aria-live="polite">
      {useSyncExternalStore(trier.subscribe, read, read)}
    </span>
  );
}

/**
 * Makes the options of a list show what they would do on the real slide: under the pointer, or reached with the arrows. `make` says what
 * the option called `id` does (null for the one in use, which shows the slide as it is). Picking one stays the list's own business; the
 * old look comes back by itself when the list is left, goes, or the deck changes.
 */
export function useTryLook(session: EditorSession, make: (id: string) => Look | null): TryLook {
  const trier = trierOf(session);
  const owner = useId();
  const latest = useRef(make);
  latest.current = make;
  useEffect(() => trier.hold(owner), [trier, owner]);
  return {
    option: (id) => ({
      // A finger does not hover: its tap picks.
      onPointerEnter: (event) => event.pointerType !== "touch" && trier.point(owner, () => latest.current(id), event),
      onFocus: () => trier.reach(owner, () => latest.current(id)),
    }),
    list: (walk) => ({
      onPointerMove: (event) => trier.moved(event),
      onPointerLeave: () => trier.leave(owner),
      onBlur: (event) => !event.currentTarget.contains(event.relatedTarget) && trier.stop(owner),
      onKeyDown: (event) => trier.walk(() => walk?.(event)),
    }),
    said: <Said trier={trier} owner={owner} />,
  };
}
